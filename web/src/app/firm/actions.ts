"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { actionError } from "@/lib/actionError";
import type { ActionState } from "@/lib/actionState";
import { api } from "@/lib/api";

const firmId = z.coerce.number().int().positive();
const optional = (v: FormDataEntryValue | null) => (v == null || String(v).trim() === "" ? undefined : String(v).trim());

export async function createFirm(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const name = z.string().trim().min(2, "Give your firm's name").max(200).parse(form.get("name"));
    await api.createFirm(name);
  } catch (e) {
    return actionError(e);
  }
  redirect("/firm");
}

export async function addClient(_: ActionState, form: FormData): Promise<ActionState> {
  let created: { company_id: number; name: string };
  try {
    const id = firmId.parse(form.get("firmId"));
    const contact = optional(form.get("contact_email"));
    const body = {
      name: z.string().trim().min(2, "Give the client's company name").max(200).parse(form.get("name")),
      sector: z.string().trim().min(2, "Give the client's sector, e.g. manufacturing").max(50).parse(form.get("sector")),
      state: optional(form.get("state")),
      listed: form.get("listed") === "on",
      service: z.string().min(1).parse(form.get("service")),
      deadline: optional(form.get("deadline")) ?? null,
      lead_email: optional(form.get("lead_email")) ?? null,
      ...(contact
        ? {
            contact_email: z.email("Client contact email looks wrong").parse(contact),
            contact_name: optional(form.get("contact_name")),
            contact_password: optional(form.get("contact_password")),
            contact_role: z.enum(["data_entry", "approver", "admin", "viewer"]).parse(form.get("contact_role")),
          }
        : {}),
    };
    created = await api.addClient(id, body);
  } catch (e) {
    return actionError(e);
  }
  redirect(`/companies/${created.company_id}/setup`);
}

export async function addFirmMember(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const id = firmId.parse(form.get("firmId"));
    const email = z.email("Email looks wrong").parse(String(form.get("email") ?? "").trim());
    const role = z.enum(["partner", "consultant"]).parse(form.get("role"));
    await api.addFirmMember(id, { email, role, name: optional(form.get("name")), password: optional(form.get("password")) });
    refresh();
    return { ok: true, message: `Added ${email} as ${role}.` };
  } catch (e) {
    return actionError(e);
  }
}

export async function updateEngagement(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const id = firmId.parse(form.get("firmId"));
    const companyId = z.coerce.number().int().positive().parse(form.get("companyId"));
    await api.updateEngagement(id, companyId, {
      service: z.string().min(1).parse(form.get("service")),
      deadline: optional(form.get("deadline")) ?? null,
      lead_email: optional(form.get("lead_email")) ?? null,
    });
    refresh();
    return { ok: true, message: "Saved." };
  } catch (e) {
    return actionError(e);
  }
}
