import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";

export default async function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Signed-in users have no business on auth pages.
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");

  return (
    <main className="flex flex-1 flex-col">
      <header className="mx-auto w-full max-w-5xl px-6 py-6">
        <Link
          href="/"
          className="font-display text-xl font-semibold tracking-tight"
        >
          ROOMKIT
        </Link>
      </header>
      <div className="mx-auto w-full max-w-md flex-1 px-6 py-12 sm:py-20">
        {children}
      </div>
    </main>
  );
}
