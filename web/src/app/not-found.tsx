import Link from "next/link";

export default function NotFound() {
  return (
    <div className="rounded-lg border border-gray-200 p-6">
      <h1 className="text-lg font-semibold text-gray-900">Not found</h1>
      <p className="mt-2 text-gray-600">That company or page doesn&apos;t exist.</p>
      <Link href="/" className="mt-4 inline-block text-emerald-700 underline">
        Back to companies
      </Link>
    </div>
  );
}
