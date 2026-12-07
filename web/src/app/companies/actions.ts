"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { actionError } from "@/lib/actionError";
import type { ActionState } from "@/lib/actionState";
import { api } from "@/lib/api";

const companyInput = z.object({
  name: z.string().trim().min(2, "Enter the company name").max(200),
  sector: z.string().trim().toLowerCase().min(2, "Enter the sector").max(50),
  state: z.string().trim().max(80).optional(),
  cin: z.string().trim().max(30).optional(),
  listed: z.literal("on").optional(),
});

export async function createCompany(_: ActionState, form: FormData): Promise<ActionState> {
  let id: number;
  try {
    const input = companyInput.parse(Object.fromEntries(form));
    const company = await api.createCompany({
      name: input.name,
      sector: input.sector,
      state: input.state || undefined,
      cin: input.cin || undefined,
      listed: input.listed === "on",
    });
    id = company.id;
  } catch (e) {
    return actionError(e);
  }
  redirect(`/companies/${id}/data`);
}
