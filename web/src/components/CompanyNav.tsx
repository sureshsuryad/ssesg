"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";

const TABS = [
  { href: "", label: "Dashboard" },
  { href: "/data", label: "Data entry" },
  { href: "/approvals", label: "Approvals" },
  { href: "/evidence", label: "Evidence" },
  { href: "/scope3", label: "Scope 3" },
  { href: "/scenarios", label: "Scenarios & targets" },
  { href: "/reports", label: "Reports" },
  { href: "/assistant", label: "AI assistant" },
  { href: "/suppliers", label: "Suppliers" },
  { href: "/sites", label: "Sites" },
  { href: "/team", label: "Team" },
  { href: "/audit", label: "Audit trail" },
];

export function CompanyNav() {
  const { id } = useParams<{ id: string }>();
  const pathname = usePathname();
  const base = `/companies/${id}`;
  return (
    <nav aria-label="Company sections" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-1 border-b border-gray-200">
        {TABS.map((t) => {
          const href = base + t.href;
          const active = t.href === "" ? pathname === base : pathname.startsWith(href);
          return (
            <li key={t.href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`block border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap ${
                  active
                    ? "border-emerald-700 text-emerald-800"
                    : "border-transparent text-gray-600 hover:text-gray-900"
                }`}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
