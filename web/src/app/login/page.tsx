import Link from "next/link";
import { Suspense } from "react";

import { LoginForm } from "./LoginForm";

const DEMO_PASSWORD = "esg-demo-2026";
const DEMO_ACCOUNTS = [
  { email: "entry@esgcompass.demo", role: "Data entry: types in and submits data" },
  { email: "approver@esgcompass.demo", role: "Approver: approves or rejects submitted data" },
];

async function Form({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : undefined;
  const email = typeof sp.email === "string" ? sp.email : undefined;
  return (
    <>
      {sp.expired && (
        <p className="mb-4 rounded-md bg-amber-50 p-3 text-sm text-amber-900">
          Your sign-in expired. Please sign in again.
        </p>
      )}
      <LoginForm next={next} email={email} />
    </>
  );
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <div className="mx-auto max-w-md">
      <h1 className="text-2xl font-semibold text-gray-900">Sign in</h1>
      <div className="mt-6 rounded-lg border border-gray-200 bg-white p-6">
        <Suspense fallback={null}>
          <Form searchParams={searchParams} />
        </Suspense>
        <p className="mt-4 text-sm text-gray-600">
          New here?{" "}
          <Link href="/signup" className="font-medium text-emerald-700 hover:underline">
            Create an account
          </Link>
        </p>
      </div>
      <section className="mt-6 rounded-lg border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-950">
        <h2 className="font-semibold">Try the demo company</h2>
        <p className="mt-1">
          These shared sign-ins can only change the sample company. Password for both:{" "}
          <code className="rounded bg-white px-1">{DEMO_PASSWORD}</code>
        </p>
        <ul className="mt-3 space-y-2">
          {DEMO_ACCOUNTS.map((a) => (
            <li key={a.email}>
              <Link
                href={`/login?email=${encodeURIComponent(a.email)}`}
                className="font-medium text-emerald-800 underline"
              >
                {a.email}
              </Link>
              <span className="block text-emerald-900/80">{a.role}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
