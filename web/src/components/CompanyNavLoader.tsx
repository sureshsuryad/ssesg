import { CompanyNav } from "@/components/CompanyNav";
import { api } from "@/lib/api";
import { MODULE_KEYS } from "@/lib/schemas";

/** Loads the company's modules and the person's role for the menu. Falls back to the full menu. */
export async function CompanyNavLoader({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) return <CompanyNav modules={[...MODULE_KEYS]} role={null} />;
  const [profile, access] = await Promise.all([
    api.profile(id).catch(() => null),
    api.myRole(id).catch(() => null),
  ]);
  return (
    <CompanyNav modules={profile?.modules ?? [...MODULE_KEYS]} role={access?.role ?? null} simple={profile?.simple ?? false} />
  );
}
