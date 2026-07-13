"use client";

import { useState, useTransition } from "react";
import {
  createShareAction,
  revokeShareAction,
} from "@/app/projects/[projectId]/sharing-actions";

export function SharePanel({
  projectId,
  hasActiveLink,
}: {
  projectId: string;
  hasActiveLink: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const shareUrl = token ? `${window.location.origin}/share/${token}` : null;

  return (
    <section
      aria-label="Sharing"
      className="print-hidden mt-10 rounded-xl border border-border bg-surface p-5"
    >
      <h2 className="font-display text-lg font-semibold">Share this plan</h2>
      <p className="mt-1 text-sm text-muted">
        Your project is private by default. A share link shows the plan and
        concept image only — never your room photos or account details. You
        can revoke it at any time.
      </p>

      {error ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      ) : null}

      {shareUrl ? (
        <div className="mt-3 rounded-lg border border-border bg-background px-4 py-3">
          <p className="text-xs text-muted">
            Copy it now — this link is shown only once:
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <code className="break-all text-sm">{shareUrl}</code>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(shareUrl);
                setCopied(true);
              }}
              className="rounded-full border border-border px-3 py-1 text-xs hover:border-foreground"
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await createShareAction(projectId);
              setError(result.error);
              setToken(result.createdToken ?? null);
              setCopied(false);
            })
          }
          className="rounded-full bg-foreground px-5 py-2 text-sm font-medium text-background transition-opacity hover:opacity-85 disabled:opacity-50"
        >
          {pending
            ? "Working…"
            : hasActiveLink || token
              ? "Create new link"
              : "Create share link"}
        </button>
        {hasActiveLink || token ? (
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await revokeShareAction(projectId);
                setError(result.error);
                setToken(null);
              })
            }
            className="rounded-full border border-border px-5 py-2 text-sm text-danger transition-colors hover:border-danger disabled:opacity-50"
          >
            Revoke link
          </button>
        ) : null}
      </div>
      {hasActiveLink && !token ? (
        <p className="mt-2 text-xs text-muted">
          A share link is active. Creating a new one revokes the old link.
        </p>
      ) : null}
    </section>
  );
}
