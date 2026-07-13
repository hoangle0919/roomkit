"use client";

// Printable plan: browser print (and its built-in save-as-PDF) is the
// reliable export path — no server-side PDF pipeline to break. Print CSS
// hides interactive controls.

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="print-hidden rounded-full border border-border px-4 py-1.5 text-sm text-muted transition-colors hover:border-foreground hover:text-foreground"
    >
      Print / save PDF
    </button>
  );
}
