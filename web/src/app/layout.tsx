import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ESG Compass",
  description:
    "India-first ESG scoring, BRSR / GRI / TCFD reporting and climate scenario analysis",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <header className="border-b border-gray-200 bg-white">
          <div className="mx-auto flex h-14 w-full max-w-6xl items-center px-4 sm:px-6">
            <Link href="/" className="text-lg font-semibold text-emerald-700">
              ESG Compass
            </Link>
          </div>
        </header>
        {process.env.READ_ONLY_DEMO === "true" && (
          <p className="bg-emerald-50 px-4 py-2 text-center text-sm text-emerald-900">
            Read-only demo with sample data. Figures use starter emission factors
            that have not yet been verified.
          </p>
        )}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
          {children}
        </main>
      </body>
    </html>
  );
}
