"use client";

// Room-photo uploader: per-file XHR uploads with real progress, retry on
// failure, and deletion. The server re-validates everything; this component
// only pre-filters obvious mistakes for faster feedback.

import { useRef, useState } from "react";

interface UploadItem {
  key: string; // client-side identity
  imageId?: string;
  name: string;
  status: "uploading" | "ready" | "error";
  progress: number;
  thumbnailUrl?: string;
  error?: string;
  file?: File; // retained for retry
}

const CLIENT_MAX_BYTES = 10 * 1024 * 1024;

export function PhotoUploader({
  projectId,
  initialImages,
  max,
}: {
  projectId: string;
  initialImages: { imageId: string; name: string; thumbnailUrl: string }[];
  max: number;
}) {
  const [items, setItems] = useState<UploadItem[]>(
    initialImages.map((img) => ({
      key: img.imageId,
      imageId: img.imageId,
      name: img.name,
      status: "ready",
      progress: 100,
      thumbnailUrl: img.thumbnailUrl,
    })),
  );
  const inputRef = useRef<HTMLInputElement>(null);

  const readyOrUploading = items.filter((i) => i.status !== "error");
  const remaining = max - readyOrUploading.length;

  function patch(key: string, update: Partial<UploadItem>) {
    setItems((current) =>
      current.map((item) => (item.key === key ? { ...item, ...update } : item)),
    );
  }

  function upload(key: string, file: File) {
    const formData = new FormData();
    formData.append("file", file);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/projects/${projectId}/images`);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        patch(key, { progress: Math.round((event.loaded / event.total) * 100) });
      }
    };
    xhr.onload = () => {
      try {
        const body = JSON.parse(xhr.responseText) as {
          imageId?: string;
          thumbnailUrl?: string;
          error?: string;
        };
        if (xhr.status === 200 && body.imageId) {
          patch(key, {
            status: "ready",
            progress: 100,
            imageId: body.imageId,
            thumbnailUrl: body.thumbnailUrl,
            file: undefined,
          });
        } else {
          patch(key, {
            status: "error",
            error: body.error ?? "Upload failed.",
          });
        }
      } catch {
        patch(key, { status: "error", error: "Upload failed." });
      }
    };
    xhr.onerror = () =>
      patch(key, { status: "error", error: "Network error — try again." });
    xhr.send(formData);
  }

  function handleFiles(files: FileList | null) {
    if (!files) return;
    const accepted = Array.from(files).slice(0, Math.max(0, remaining));
    for (const file of accepted) {
      const key = `${file.name}-${Date.now()}-${Math.random()}`;
      if (file.size > CLIENT_MAX_BYTES) {
        setItems((current) => [
          ...current,
          {
            key,
            name: file.name,
            status: "error",
            progress: 0,
            error: "Over 10 MB — choose a smaller photo.",
          },
        ]);
        continue;
      }
      setItems((current) => [
        ...current,
        { key, name: file.name, status: "uploading", progress: 0, file },
      ]);
      upload(key, file);
    }
    if (inputRef.current) inputRef.current.value = "";
  }

  async function remove(item: UploadItem) {
    if (item.imageId) {
      const response = await fetch(`/api/images/${item.imageId}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        patch(item.key, { error: "Could not delete — try again." });
        return;
      }
    }
    setItems((current) => current.filter((i) => i.key !== item.key));
  }

  function retry(item: UploadItem) {
    if (!item.file) {
      setItems((current) => current.filter((i) => i.key !== item.key));
      return;
    }
    patch(item.key, { status: "uploading", progress: 0, error: undefined });
    upload(item.key, item.file);
  }

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        onChange={(e) => handleFiles(e.target.files)}
        className="sr-only"
        id="photo-input"
        aria-label="Choose room photos"
      />
      <label
        htmlFor="photo-input"
        className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-10 text-center transition-colors ${
          remaining > 0
            ? "border-border bg-surface hover:border-foreground"
            : "pointer-events-none border-border bg-surface opacity-50"
        }`}
      >
        <span className="text-sm font-medium">
          {remaining > 0
            ? "Add room photos"
            : `Maximum of ${max} photos reached`}
        </span>
        <span className="mt-1 text-xs text-muted">
          JPEG, PNG, or WebP · up to 10 MB each · {remaining} of {max} slots
          left
        </span>
      </label>

      {items.length > 0 ? (
        <ul className="mt-4 space-y-2">
          {items.map((item) => (
            <li
              key={item.key}
              className="flex items-center gap-3 rounded-lg border border-border px-3 py-2.5"
            >
              {item.thumbnailUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- signed, short-lived URL; next/image optimization would re-fetch after expiry
                <img
                  src={item.thumbnailUrl}
                  alt=""
                  className="h-12 w-12 rounded-md object-cover"
                />
              ) : (
                <span className="flex h-12 w-12 items-center justify-center rounded-md bg-surface-strong text-xs text-muted">
                  {item.status === "uploading" ? "…" : "!"}
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{item.name}</span>
                {item.status === "uploading" ? (
                  <span className="mt-1 block h-1.5 w-full overflow-hidden rounded-full bg-surface-strong">
                    <span
                      className="block h-full rounded-full bg-accent transition-all"
                      style={{ width: `${item.progress}%` }}
                    />
                  </span>
                ) : null}
                {item.status === "error" ? (
                  <span className="block text-xs text-danger">
                    {item.error}
                  </span>
                ) : null}
              </span>
              {item.status === "error" && item.file ? (
                <button
                  type="button"
                  onClick={() => retry(item)}
                  className="rounded-full border border-border px-3 py-1.5 text-xs transition-colors hover:border-foreground"
                >
                  Retry
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => remove(item)}
                disabled={item.status === "uploading"}
                className="rounded-full border border-border px-3 py-1.5 text-xs text-muted transition-colors hover:border-danger hover:text-danger disabled:opacity-40"
                aria-label={`Remove ${item.name}`}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
