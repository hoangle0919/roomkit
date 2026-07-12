"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { Product } from "@/generated/prisma/client";
import {
  FURNITURE_SLOTS,
  INSTALLATION_TYPES,
  PRIORITIES,
  PRIORITY_LABELS,
  PRODUCT_CATEGORIES,
  ROOM_TYPE_LABELS,
  ROOM_TYPES,
  STOCK_STATUSES,
  STYLE_LABELS,
  STYLES,
} from "@/lib/domain/enums";
import type { ProductFormState } from "./actions";

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="block text-sm font-medium">{label}</span>
      <span className="mt-1.5 block">{children}</span>
      {error ? <span className="mt-1 block text-sm text-danger">{error}</span> : null}
    </label>
  );
}

const inputClass =
  "w-full rounded-lg border border-border bg-background px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-foreground";

export function ProductForm({
  product,
  alternatives,
  candidates,
  action,
}: {
  product?: Product;
  alternatives: string[];
  candidates: { id: string; name: string; category: string }[];
  action: (
    prev: ProductFormState,
    formData: FormData,
  ) => Promise<ProductFormState>;
}) {
  const [state, formAction, pending] = useActionState(action, {
    error: null,
  } as ProductFormState);
  const fe = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-8" noValidate>
      {state.error ? (
        <p
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger"
        >
          {state.error}
        </p>
      ) : null}

      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Name" error={fe.name}>
          <input
            name="name"
            defaultValue={product?.name}
            required
            className={inputClass}
          />
        </Field>
        <Field label="Slug (blank = derive from name)" error={fe.slug}>
          <input
            name="slug"
            defaultValue={product?.slug}
            placeholder="auto"
            className={inputClass}
          />
        </Field>
        <Field label="Category" error={fe.category}>
          <select
            name="category"
            defaultValue={product?.category ?? "LIGHTING"}
            className={inputClass}
          >
            {PRODUCT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c.replace(/_/g, " ").toLowerCase()}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Installation" error={fe.installationType}>
          <select
            name="installationType"
            defaultValue={product?.installationType ?? "FREESTANDING"}
            className={inputClass}
          >
            {INSTALLATION_TYPES.map((t) => (
              <option key={t} value={t}>
                {t.replace(/_/g, " ").toLowerCase()}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Price (USD)" error={fe.priceCents}>
          <input
            name="priceDollars"
            type="number"
            step="0.01"
            min="0"
            defaultValue={
              product ? (product.priceCents / 100).toFixed(2) : ""
            }
            required
            className={inputClass}
          />
        </Field>
        <Field label="Stock status" error={fe.stockStatus}>
          <select
            name="stockStatus"
            defaultValue={product?.stockStatus ?? "IN_STOCK"}
            className={inputClass}
          >
            {STOCK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.replace(/_/g, " ").toLowerCase()}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Width (cm)" error={fe.widthCm}>
          <input
            name="widthCm"
            type="number"
            min="1"
            defaultValue={product?.widthCm ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Depth (cm)" error={fe.depthCm}>
          <input
            name="depthCm"
            type="number"
            min="1"
            defaultValue={product?.depthCm ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Height (cm)" error={fe.heightCm}>
          <input
            name="heightCm"
            type="number"
            min="1"
            defaultValue={product?.heightCm ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Outlets required" error={fe.outletsRequired}>
          <input
            name="outletsRequired"
            type="number"
            min="0"
            max="4"
            defaultValue={product?.outletsRequired ?? 0}
            className={inputClass}
          />
        </Field>
        <Field label="Furniture slot (conflict detection)" error={fe.furnitureSlot}>
          <select
            name="furnitureSlot"
            defaultValue={product?.furnitureSlot ?? ""}
            className={inputClass}
          >
            <option value="">none</option>
            {FURNITURE_SLOTS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Shipping estimate (days)" error={fe.estimatedShippingDays}>
          <input
            name="estimatedShippingDays"
            type="number"
            min="0"
            max="60"
            defaultValue={product?.estimatedShippingDays ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Merchant" error={fe.merchant}>
          <input
            name="merchant"
            defaultValue={product?.merchant}
            required
            className={inputClass}
          />
        </Field>
        <Field label="Product URL (https)" error={fe.productUrl}>
          <input
            name="productUrl"
            type="url"
            defaultValue={product?.productUrl}
            required
            className={inputClass}
          />
        </Field>
        <Field label="Image URL (https, optional)" error={fe.imageUrl}>
          <input
            name="imageUrl"
            type="url"
            defaultValue={product?.imageUrl ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Colors (comma-separated)" error={fe.colorTags}>
          <input
            name="colorTags"
            defaultValue={product?.colorTags.join(", ")}
            placeholder="warm white, oak"
            className={inputClass}
          />
        </Field>
      </div>

      <Field label="Description" error={fe.description}>
        <textarea
          name="description"
          rows={2}
          defaultValue={product?.description ?? ""}
          className={inputClass}
        />
      </Field>

      <fieldset className="rounded-xl border border-border p-4">
        <legend className="px-1 text-sm font-medium">
          Physical constraints
        </legend>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {(
            [
              ["requiresDrilling", "Requires drilling", product?.requiresDrilling],
              ["requiresAdhesive", "Requires adhesive", product?.requiresAdhesive],
              ["isWallMounted", "Wall-mounted", product?.isWallMounted],
              ["isFloorLamp", "Floor lamp", product?.isFloorLamp],
              ["active", "Active", product?.active ?? true],
            ] as const
          ).map(([name, label, checked]) => (
            <label key={name} className="flex items-center gap-2">
              <input
                type="checkbox"
                name={name}
                defaultChecked={!!checked}
                className="accent-current"
              />
              {label}
            </label>
          ))}
        </div>
        {fe.isWallMounted || fe.requiresAdhesive ? (
          <p className="mt-2 text-sm text-danger">
            {fe.isWallMounted ?? fe.requiresAdhesive}
          </p>
        ) : null}
      </fieldset>

      <div className="grid gap-6 lg:grid-cols-3">
        <fieldset className="rounded-xl border border-border p-4">
          <legend className="px-1 text-sm font-medium">Style tags</legend>
          <div className="space-y-1.5 text-sm">
            {STYLES.map((s) => (
              <label key={s} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  name="styleTags"
                  value={s}
                  defaultChecked={product?.styleTags.includes(s)}
                  className="accent-current"
                />
                {STYLE_LABELS[s]}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="rounded-xl border border-border p-4">
          <legend className="px-1 text-sm font-medium">
            Room tags (blank = all rooms)
          </legend>
          <div className="space-y-1.5 text-sm">
            {ROOM_TYPES.map((r) => (
              <label key={r} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  name="roomTags"
                  value={r}
                  defaultChecked={product?.roomTags.includes(r)}
                  className="accent-current"
                />
                {ROOM_TYPE_LABELS[r]}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="rounded-xl border border-border p-4">
          <legend className="px-1 text-sm font-medium">Serves priorities</legend>
          <div className="space-y-1.5 text-sm">
            {PRIORITIES.map((p) => (
              <label key={p} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  name="functionTags"
                  value={p}
                  defaultChecked={product?.functionTags.includes(p)}
                  className="accent-current"
                />
                {PRIORITY_LABELS[p]}
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <fieldset className="rounded-xl border border-border p-4">
        <legend className="px-1 text-sm font-medium">
          Alternative products
        </legend>
        <p className="text-xs text-muted">
          Shown as swap options for the same slot. Same-category products
          listed first.
        </p>
        <div className="mt-3 grid max-h-64 gap-1.5 overflow-y-auto text-sm sm:grid-cols-2">
          {candidates.map((candidate) => (
            <label key={candidate.id} className="flex items-center gap-2">
              <input
                type="checkbox"
                name="alternativeIds"
                value={candidate.id}
                defaultChecked={alternatives.includes(candidate.id)}
                className="accent-current"
              />
              <span className="truncate">
                {candidate.name}
                <span className="ml-1 text-xs text-muted">
                  ({candidate.category.toLowerCase().replace(/_/g, " ")})
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex items-center justify-between gap-4 border-t border-border pt-6">
        <Link
          href="/admin/products"
          className="rounded-full border border-border px-5 py-2.5 text-sm text-muted transition-colors hover:border-foreground hover:text-foreground"
        >
          Cancel
        </Link>
        <button
          type="submit"
          disabled={pending}
          className="rounded-full bg-foreground px-6 py-2.5 text-sm font-medium text-background transition-opacity hover:opacity-85 disabled:opacity-50"
        >
          {pending ? "Saving…" : product ? "Save changes" : "Create product"}
        </button>
      </div>
    </form>
  );
}
