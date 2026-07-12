// Local-disk storage provider (STORAGE_PROVIDER=local). Files live under
// STORAGE_LOCAL_ROOT (gitignored), which sits outside the public/ tree so
// nothing is ever served statically. Reads happen exclusively through the
// signed-URL route handler.

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { serverEnv } from "@/lib/env";
import { assertValidKey, type StorageProvider } from "./types";

function rootDir(): string {
  return path.resolve(process.cwd(), serverEnv().STORAGE_LOCAL_ROOT);
}

function resolveKey(key: string): string {
  assertValidKey(key);
  const abs = path.resolve(rootDir(), key);
  // Belt and braces on top of key validation: never escape the root.
  if (!abs.startsWith(rootDir() + path.sep)) {
    throw new Error("Storage key resolves outside the storage root");
  }
  return abs;
}

const META_SUFFIX = ".contenttype";

export const localStorageProvider: StorageProvider = {
  name: "local",

  async put(key, data, contentType) {
    const file = resolveKey(key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, data);
    await writeFile(file + META_SUFFIX, contentType, "utf8");
  },

  async get(key) {
    const file = resolveKey(key);
    try {
      const [data, contentType] = await Promise.all([
        readFile(file),
        readFile(file + META_SUFFIX, "utf8").catch(
          () => "application/octet-stream",
        ),
      ]);
      return { data, contentType };
    } catch {
      return null;
    }
  },

  async delete(key) {
    const file = resolveKey(key);
    await rm(file, { force: true });
    await rm(file + META_SUFFIX, { force: true });
  },
};
