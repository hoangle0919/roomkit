"use client";

// Two-step destructive action: click once to arm, confirm to execute.

import { useState, useTransition } from "react";

export function ConfirmDelete({
  label,
  confirmLabel,
  warning,
  onDelete,
}: {
  label: string;
  confirmLabel: string;
  warning: string;
  onDelete: () => Promise<void>;
}) {
  const [armed, setArmed] = useState(false);
  const [pending, startTransition] = useTransition();

  if (!armed) {
    return (
      <button
        type="button"
        onClick={() => setArmed(true)}
        className="rounded-full border border-border px-5 py-2.5 text-sm text-danger transition-colors hover:border-danger"
      >
        {label}
      </button>
    );
  }

  return (
    <div className="rounded-xl border border-danger/40 bg-danger/5 p-4">
      <p className="text-sm">{warning}</p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => startTransition(() => onDelete())}
          className="rounded-full bg-danger px-5 py-2 text-sm font-medium text-background transition-opacity hover:opacity-85 disabled:opacity-50"
        >
          {pending ? "Deleting…" : confirmLabel}
        </button>
        <button
          type="button"
          onClick={() => setArmed(false)}
          disabled={pending}
          className="rounded-full border border-border px-5 py-2 text-sm text-muted transition-colors hover:border-foreground"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
