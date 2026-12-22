"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { actionError } from "@/lib/actionError";
import type { ActionState } from "@/lib/actionState";
import { api } from "@/lib/api";
import { fySchema } from "@/lib/schemas";

const score = z.coerce.number().int().min(1, "Scores run from 1 to 5").max(5, "Scores run from 1 to 5");

export async function saveMateriality(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const companyId = z.coerce.number().int().positive().parse(form.get("companyId"));
    const fy = fySchema.parse(form.get("fy"));
    const th = String(form.get("threshold") ?? "");
    const keys = form.getAll("topic").map(String);
    const topics = keys.flatMap((k) => {
      const impact = String(form.get(`impact:${k}`) ?? "");
      const financial = String(form.get(`financial:${k}`) ?? "");
      if (!impact && !financial) return [];
      if (!impact || !financial) throw new z.ZodError([{ code: "custom", path: [k], message: `Give both scores for ${k.replaceAll("_", " ")}` }]);
      const rationale = String(form.get(`rationale:${k}`) ?? "").trim();
      return [{ topic_key: k, impact: score.parse(impact), financial: score.parse(financial), rationale: rationale || null }];
    });
    const res = await api.saveMateriality(companyId, { fy, threshold: th ? score.parse(th) : null, topics });
    refresh();
    return {
      ok: true,
      message: res.threshold
        ? `Saved. ${res.material.length} material topic${res.material.length === 1 ? "" : "s"}.`
        : "Saved. Set the threshold to see which topics are material.",
    };
  } catch (e) {
    return actionError(e);
  }
}
