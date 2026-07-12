import Link from "next/link";
import { signOutAction } from "@/app/(auth)/actions";
import type { User } from "@/generated/prisma/client";

export function AppShell({
  user,
  children,
}: {
  user: User;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-1 flex-col">
      <header className="border-b border-border">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-6">
            <Link
              href="/dashboard"
              className="font-display text-lg font-semibold tracking-tight"
            >
              ROOMKIT
            </Link>
            <nav aria-label="Main" className="flex items-center gap-4 text-sm">
              <Link
                href="/dashboard"
                className="text-muted transition-colors hover:text-foreground"
              >
                Projects
              </Link>
              {user.role === "ADMIN" ? (
                <>
                  <Link
                    href="/admin"
                    className="text-muted transition-colors hover:text-foreground"
                  >
                    Admin
                  </Link>
                  <Link
                    href="/admin/products"
                    className="text-muted transition-colors hover:text-foreground"
                  >
                    Products
                  </Link>
                </>
              ) : null}
            </nav>
          </div>
          <div className="flex items-center gap-4">
            <span className="hidden text-sm text-muted sm:inline">
              {user.email}
            </span>
            <form action={signOutAction}>
              <button
                type="submit"
                className="rounded-full border border-border px-4 py-1.5 text-sm text-muted transition-colors hover:border-foreground hover:text-foreground"
              >
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        {children}
      </main>
    </div>
  );
}
