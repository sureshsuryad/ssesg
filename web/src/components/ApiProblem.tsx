/** Shown instead of a page when the API cannot be used. The message never contains the API key. */
export function ApiProblem({ message }: { message: string }) {
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 p-6" role="alert">
      <h1 className="text-lg font-semibold text-red-900">
        We couldn&apos;t load the data
      </h1>
      <p className="mt-2 text-red-800" data-testid="api-problem">
        {message}
      </p>
      <p className="mt-3 text-sm text-red-700">
        Refresh the page to try again. The server can take up to a minute to wake up after a quiet spell.
      </p>
    </div>
  );
}
