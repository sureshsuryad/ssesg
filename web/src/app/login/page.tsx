import Link from "next/link";
import { Suspense } from "react";

import { LoginForm } from "./LoginForm";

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
    </div>
  );
}
