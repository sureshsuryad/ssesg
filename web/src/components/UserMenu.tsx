import Link from "next/link";
import { unstable_rethrow } from "next/navigation";

import { logout } from "@/app/auth/actions";
import { api } from "@/lib/api";
import { getToken } from "@/lib/session";

/** Sign-in state in the header. Never breaks the page: if the API is down it shows "Sign in". */
export async function UserMenu() {
  const token = await getToken();
  let name: string | null = null;
  if (token) {
    try {
      name = (await api.me()).name;
    } catch (e) {
      unstable_rethrow(e);
      name = null;
    }
  }
  if (!name) {
    return (
      <div className="flex items-center gap-3 text-sm">
        <Link href="/login" className="font-medium text-emerald-700 hover:underline">
          Sign in
        </Link>
        <Link
          href="/signup"
          className="hidden rounded-md bg-emerald-700 px-3 py-1.5 font-medium text-white hover:bg-emerald-800 sm:inline-block"
        >
          Create account
        </Link>
      </div>
    );
  }
  return (
    <form action={logout} className="flex items-center gap-4 text-sm">
      <Link href="/firm" className="font-medium text-gray-700 hover:text-gray-900">
        Consultants
      </Link>
      <Link href="/settings" className="font-medium text-gray-700 hover:text-gray-900">
        Settings
      </Link>
      <span className="hidden max-w-48 truncate text-gray-700 sm:inline" data-testid="user-name">
        {name}
      </span>
      <button type="submit" className="font-medium text-emerald-700 hover:underline">
        Sign out
      </button>
    </form>
  );
}
