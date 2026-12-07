import type { ReactNode } from "react";

export function Card({
  title,
  children,
  className = "",
}: {
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`min-w-0 rounded-lg border border-gray-200 bg-white p-5 ${className}`}
      aria-label={title}
    >
      {title && (
        <h2 className="mb-4 text-sm font-semibold text-gray-700">{title}</h2>
      )}
      {children}
    </section>
  );
}
