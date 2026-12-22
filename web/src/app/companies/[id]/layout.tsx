import Link from "next/link";
import { Suspense } from "react";

import { CompanyNavLoader } from "@/components/CompanyNavLoader";

export default function CompanyLayout({ children, params }: LayoutProps<"/companies/[id]">) {
  return (
    <>
      <Link href="/" className="text-sm text-emerald-700 hover:underline">
        ← All companies
      </Link>
      <div className="mt-3">
        <Suspense fallback={<div className="h-10 border-b border-gray-200" />}>
          <CompanyNavLoader params={params} />
        </Suspense>
      </div>
      <div className="mt-6">{children}</div>
    </>
  );
}
