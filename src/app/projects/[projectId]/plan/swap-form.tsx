"use client";

import { useActionState, useState } from "react";
import { swapAction, type PlanEditState } from "./actions";

export interface SwapOption {
  id: string;
  name: string;
  priceCents: number;
  merchant: string;
}

export function SwapForm({
  planId,
  outProductId,
  options,
}: {
  planId: string;
  outProductId: string;
  options: SwapOption[];
}) {
  const [open, setOpen] = useState(false);
  const bound = swapAction.bind(null, planId, outProductId);
  const [state, formAction, pending] = useActionState(bound, {
    error: null,
  } as PlanEditState);

  if (options.length === 0) return null;

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="text-xs text-muted underline decoration-dotted hover:text-foreground"
      >
        Swap for something else ({options.length} option
        {options.length > 1 ? "s" : ""})
      </button>
      {open ? (
        <form action={formAction} className="mt-2 flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor={`swap-${outProductId}`}>
            Replacement product
          </label>
          <select
            id={`swap-${outProductId}`}
            name="inProductId"
            required
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-foreground"
          >
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name} — ${(option.priceCents / 100).toFixed(2)} (
                {option.merchant})
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={pending}
            className="rounded-full border border-border px-4 py-2 text-sm transition-colors hover:border-foreground disabled:opacity-50"
          >
            {pending ? "Checking…" : "Swap"}
          </button>
          {state.error ? (
            <p role="alert" className="w-full text-sm text-danger">
              {state.error}
            </p>
          ) : null}
        </form>
      ) : null}
    </div>
  );
}
