"use client";

// Shared accessible form primitives for the wizard. Server actions remain
// the validation authority; these components only improve the experience.

import { useId, useState } from "react";

export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1.5 text-sm text-danger">
      {message}
    </p>
  );
}

export function TextField({
  label,
  name,
  defaultValue,
  error,
  hint,
  type = "text",
  required,
  inputMode,
  suffix,
}: {
  label: string;
  name: string;
  defaultValue?: string | number | null;
  error?: string;
  hint?: string;
  type?: string;
  required?: boolean;
  inputMode?: "numeric" | "decimal" | "text";
  suffix?: string;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <div className="relative mt-1.5">
        <input
          id={id}
          name={name}
          type={type}
          inputMode={inputMode}
          defaultValue={defaultValue ?? ""}
          required={required}
          step={type === "number" ? "any" : undefined}
          className="w-full rounded-lg border border-border bg-background px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-foreground"
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        />
        {suffix ? (
          <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-sm text-muted">
            {suffix}
          </span>
        ) : null}
      </div>
      {hint && !error ? (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-muted">
          {hint}
        </p>
      ) : null}
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

export function CheckboxCardGroup<T extends string>({
  legend,
  name,
  options,
  defaultSelected,
  error,
  hint,
  max,
  multiple = true,
}: {
  legend: string;
  name: string;
  options: { value: T; label: string; description?: string }[];
  defaultSelected: T[];
  error?: string;
  hint?: string;
  max?: number;
  multiple?: boolean;
}) {
  const id = useId();
  const [selected, setSelected] = useState<T[]>(defaultSelected);

  function toggle(value: T) {
    setSelected((current) => {
      if (!multiple) return [value];
      if (current.includes(value)) return current.filter((v) => v !== value);
      if (max && current.length >= max) return current;
      return [...current, value];
    });
  }

  return (
    <fieldset>
      <legend className="text-sm font-medium">{legend}</legend>
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {options.map((option) => {
          const checked = selected.includes(option.value);
          return (
            <label
              key={option.value}
              className={`flex cursor-pointer items-start gap-3 rounded-lg border px-4 py-3 transition-colors ${
                checked
                  ? "border-foreground bg-surface-strong"
                  : "border-border bg-background hover:border-muted"
              }`}
            >
              <input
                type={multiple ? "checkbox" : "radio"}
                name={name}
                value={option.value}
                checked={checked}
                onChange={() => toggle(option.value)}
                className="mt-0.5 accent-current"
              />
              <span>
                <span className="block text-sm font-medium">
                  {option.label}
                </span>
                {option.description ? (
                  <span className="mt-0.5 block text-xs text-muted">
                    {option.description}
                  </span>
                ) : null}
              </span>
            </label>
          );
        })}
      </div>
      <FieldError id={`${id}-error`} message={error} />
    </fieldset>
  );
}
