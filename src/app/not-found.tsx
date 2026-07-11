import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 py-24 text-center">
      <p className="font-mono text-sm text-accent">404</p>
      <h1 className="font-display mt-3 text-3xl font-semibold tracking-tight">
        This page doesn&apos;t exist
      </h1>
      <p className="mt-3 max-w-sm text-sm text-muted">
        The page you&apos;re looking for was moved, deleted, or never existed.
      </p>
      <Link
        href="/"
        className="mt-8 rounded-full border border-border px-5 py-2.5 text-sm transition-colors hover:border-foreground"
      >
        Back to home
      </Link>
    </main>
  );
}
