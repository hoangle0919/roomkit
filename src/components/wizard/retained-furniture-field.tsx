"use client";

// Repeatable retained-furniture rows. Serialized to JSON in a hidden input
// so the plain-FormData server action can parse and Zod-validate it.

import { useState } from "react";
import { FURNITURE_SLOTS } from "@/lib/domain/enums";

interface Row {
  label: string;
  slot?: string;
}

export function RetainedFurnitureField({
  defaultItems,
  error,
}: {
  defaultItems: Row[];
  error?: string;
}) {
  const [rows, setRows] = useState<Row[]>(defaultItems);

  function update(index: number, patch: Partial<Row>) {
    setRows((current) =>
      current.map((row, i) =>
        i === index
          ? {
              ...row,
              ...patch,
              ...(patch.slot === "" ? { slot: undefined } : {}),
            }
          : row,
      ),
    );
  }

  const serialized = JSON.stringify(
    rows
      .map((row) => ({
        label: row.label.trim(),
        ...(row.slot ? { slot: row.slot } : {}),
      }))
      .filter((row) => row.label.length > 0),
  );

  return (
    <div>
      <p className="text-sm font-medium">Furniture you&apos;re keeping</p>
      <p className="mt-1 text-xs text-muted">
        We won&apos;t recommend replacements for anything you list here.
      </p>
      <input type="hidden" name="retainedFurniture" value={serialized} />
      <div className="mt-3 space-y-2">
        {rows.map((row, index) => (
          <div key={index} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={row.label}
              onChange={(e) => update(index, { label: e.target.value })}
              placeholder="e.g. my standing desk"
              aria-label={`Kept furniture item ${index + 1}`}
              maxLength={60}
              className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-foreground"
            />
            <select
              value={row.slot ?? ""}
              onChange={(e) => update(index, { slot: e.target.value })}
              aria-label={`Type of item ${index + 1}`}
              className="rounded-lg border border-border bg-background px-3 py-2.5 text-sm outline-none transition-colors focus:border-foreground"
            >
              <option value="">type (optional)</option>
              {FURNITURE_SLOTS.map((slot) => (
                <option key={slot} value={slot}>
                  {slot}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() =>
                setRows((current) => current.filter((_, i) => i !== index))
              }
              aria-label={`Remove item ${index + 1}`}
              className="rounded-full border border-border px-3 py-2 text-sm text-muted transition-colors hover:border-danger hover:text-danger"
            >
              Remove
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setRows((current) => [...current, { label: "" }])}
        disabled={rows.length >= 10}
        className="mt-3 rounded-full border border-border px-4 py-2 text-sm text-muted transition-colors hover:border-foreground hover:text-foreground disabled:opacity-50"
      >
        + Add furniture
      </button>
      {error ? <p className="mt-1.5 text-sm text-danger">{error}</p> : null}
    </div>
  );
}
