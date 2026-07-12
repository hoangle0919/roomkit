"use client";

import { useActionState } from "react";
import {
  addAdminNoteAction,
  type AdminActionState,
} from "@/app/admin/actions";

export function NoteForm({ projectId }: { projectId: string }) {
  const [state, formAction, pending] = useActionState(addAdminNoteAction, {
    error: null,
  } as AdminActionState);

  return (
    <form action={formAction} className="mt-4">
      <input type="hidden" name="projectId" value={projectId} />
      <label htmlFor="admin-note" className="sr-only">
        Internal note
      </label>
      <textarea
        id="admin-note"
        name="body"
        rows={2}
        required
        maxLength={2000}
        placeholder="Internal note — never visible to the user"
        className="w-full rounded-lg border border-border bg-background px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-foreground"
      />
      {state.error ? (
        <p className="mt-1 text-sm text-danger">{state.error}</p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="mt-2 rounded-full border border-border px-4 py-2 text-sm transition-colors hover:border-foreground disabled:opacity-50"
      >
        {pending ? "Adding…" : "Add note"}
      </button>
    </form>
  );
}
