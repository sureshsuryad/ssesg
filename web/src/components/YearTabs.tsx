import Link from "next/link";

export function YearTabs({
  companyId,
  years,
  current,
}: {
  companyId: number;
  years: string[];
  current: string;
}) {
  return (
    <nav aria-label="Financial year" className="flex flex-wrap gap-2">
      {years.map((fy) => {
        const active = fy === current;
        return (
          <Link
            key={fy}
            href={`/companies/${companyId}?fy=${fy}`}
            aria-current={active ? "page" : undefined}
            className={`rounded-full border px-3 py-1 text-sm ${
              active
                ? "border-emerald-700 bg-emerald-700 text-white"
                : "border-gray-300 text-gray-700 hover:border-emerald-700 hover:text-emerald-800"
            }`}
          >
            {fy}
          </Link>
        );
      })}
    </nav>
  );
}
