"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { actionError } from "@/lib/actionError";
import type { ActionState } from "@/lib/actionState";
import { api } from "@/lib/api";
import { fySchema } from "@/lib/schemas";

const companyId = z.coerce.number().int().positive();

export async function addProduct(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const i = z
      .object({
        companyId,
        name: z.string().trim().min(2, "Name the product").max(200),
        unit: z.string().trim().min(1, "Give the declared unit, e.g. one pump or one tonne").max(40),
        fy: fySchema,
        annual_output: z.coerce.number().positive("Units made in the year must be above zero"),
        allocation_pct: z.coerce.number().min(0).max(100, "Share is 0 to 100%"),
      })
      .parse(Object.fromEntries(form));
    await api.addProduct(i.companyId, i);
    refresh();
    return { ok: true, message: `Added ${i.name}. Now add its materials.` };
  } catch (e) {
    return actionError(e);
  }
}

export async function addMaterial(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const i = z
      .object({
        companyId,
        productId: z.coerce.number().int().positive(),
        description: z.string().trim().min(1, "Describe the material").max(200),
        factor_key: z.string().min(1, "Choose a factor"),
        quantity_per_unit: z.coerce.number().positive("Quantity must be above zero"),
      })
      .parse(Object.fromEntries(form));
    await api.addMaterial(i.companyId, i.productId, i);
    refresh();
    return { ok: true, message: `Added ${i.description}.` };
  } catch (e) {
    return actionError(e);
  }
}
