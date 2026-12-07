import Link from "next/link";

import { SignupForm } from "./SignupForm";

export default function SignupPage() {
  return (
    <div className="mx-auto max-w-md">
      <h1 className="text-2xl font-semibold text-gray-900">Create an account</h1>
      <p className="mt-1 text-gray-600">
        Then add your company. You become its admin and can invite colleagues.
      </p>
      <div className="mt-6 rounded-lg border border-gray-200 bg-white p-6">
        <SignupForm />
        <p className="mt-4 text-sm text-gray-600">
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-emerald-700 hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
