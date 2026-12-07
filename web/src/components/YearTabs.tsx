import Link from "next/link";

/** Links to the same page for each financial year (?fy=...). */
export function YearTabs({
  companyId,
  years,
  current,
  path = "",
  label = "Financial year",
}: {
  companyId: number;
  years: string[];
  current: string;
  path?: string;
  label?: string;
}) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-2">
      {years.map((fy) => {
        const active = fy === current;
        return (
          <Link
            key={fy}
            href={`/companies/${companyId}${path}?fy=${fy}`}
            aria-current={active ? "page" : undefined}
            className={`rounded-full border px-3 py-1 text-sm ${
              active
                ? "border-emerald-700 bg-emerald-700 text-white"
                : "border-gray-300 bg-white text-gray-700 hover:border-emerald-700 hover:text-emerald-800"
            }`}
          >
            {fy}
          </Link>
        );
      })}
    </nav>
  );
}
