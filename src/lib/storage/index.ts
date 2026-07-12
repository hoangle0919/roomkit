import { serverEnv } from "@/lib/env";
import { localStorageProvider } from "./local";
import { supabaseStorageProvider } from "./supabase";
import type { StorageProvider } from "./types";

export function storageProvider(): StorageProvider {
  return serverEnv().STORAGE_PROVIDER === "supabase"
    ? supabaseStorageProvider
    : localStorageProvider;
}
