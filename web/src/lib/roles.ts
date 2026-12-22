import type { Role } from "./schemas";

/** Auditors read like viewers; the label only tells the team who they are. */
export const ROLE_RANK: Record<Role, number> = { auditor: 0, viewer: 0, data_entry: 1, approver: 2, admin: 3 };

export function can(role: Role | null, minimum: Role): boolean {
  return role !== null && ROLE_RANK[role] >= ROLE_RANK[minimum];
}
