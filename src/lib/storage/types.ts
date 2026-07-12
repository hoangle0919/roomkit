// Private object-storage boundary. Keys are namespaced per project and are
// never exposed as public URLs — reads go through short-lived signed URLs
// minted server-side after an ownership check.

export interface StorageProvider {
  readonly name: "local" | "supabase";
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<{ data: Buffer; contentType: string } | null>;
  delete(key: string): Promise<void>;
}

// Object keys are strictly validated everywhere they cross a boundary:
// lowercase alphanumerics, dashes, underscores, dots and slashes; no
// traversal, no leading slash, no empty segments.
const KEY_PATTERN = /^[a-z0-9][a-z0-9/_.-]*$/;

export function assertValidKey(key: string): void {
  if (
    !KEY_PATTERN.test(key) ||
    key.includes("..") ||
    key.includes("//") ||
    key.endsWith("/")
  ) {
    throw new Error(`Invalid storage key: ${key}`);
  }
}
