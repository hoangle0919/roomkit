// Supabase Storage provider (STORAGE_PROVIDER=supabase). Uses the private
// `room-images` bucket via the service-role key — server-only, enforced by
// env validation. Public URLs are never created for this bucket; downstream
// code signs access through the same route-handler scheme as local storage,
// so switching providers changes no URLs anywhere else in the app.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { serverEnv } from "@/lib/env";
import { assertValidKey, type StorageProvider } from "./types";

export const SUPABASE_BUCKET = "room-images";

let client: SupabaseClient | null = null;

function supabase(): SupabaseClient {
  if (!client) {
    const env = serverEnv();
    client = createClient(
      env.NEXT_PUBLIC_SUPABASE_URL as string,
      env.SUPABASE_SERVICE_ROLE_KEY as string,
      { auth: { persistSession: false } },
    );
  }
  return client;
}

export const supabaseStorageProvider: StorageProvider = {
  name: "supabase",

  async put(key, data, contentType) {
    assertValidKey(key);
    const { error } = await supabase()
      .storage.from(SUPABASE_BUCKET)
      .upload(key, data, { contentType, upsert: true });
    if (error) throw new Error(`Supabase upload failed: ${error.message}`);
  },

  async get(key) {
    assertValidKey(key);
    const { data, error } = await supabase()
      .storage.from(SUPABASE_BUCKET)
      .download(key);
    if (error || !data) return null;
    return {
      data: Buffer.from(await data.arrayBuffer()),
      contentType: data.type || "application/octet-stream",
    };
  },

  async delete(key) {
    assertValidKey(key);
    const { error } = await supabase()
      .storage.from(SUPABASE_BUCKET)
      .remove([key]);
    if (error) throw new Error(`Supabase delete failed: ${error.message}`);
  },
};
