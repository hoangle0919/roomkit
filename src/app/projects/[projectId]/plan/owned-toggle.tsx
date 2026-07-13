"use client";

import { useState, useTransition } from "react";
import { toggleOwnedAction } from "./actions";

export function OwnedToggle({
  planId,
  productId,
  alreadyOwned,
}: {
  planId: string;
  productId: string;
  alreadyOwned: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await toggleOwnedAction(
              planId,
              productId,
              !alreadyOwned,
            );
            setError(result.error);
          })
        }
        aria-pressed={alreadyOwned}
        className={`rounded-full border px-3 py-1.5 text-xs transition-colors disabled:opacity-50 ${
          alreadyOwned
            ? "border-success bg-success/10 text-success"
            : "border-border text-muted hover:border-foreground hover:text-foreground"
        }`}
      >
        {alreadyOwned ? "✓ Already owned" : "I already own this"}
      </button>
      {error ? <p className="mt-1 text-xs text-danger">{error}</p> : null}
    </div>
  );
}
