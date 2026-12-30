import { Directory, File, Paths } from "expo-file-system";
import type { CacheStorage } from "@/features/master-data/list-cache";

function cacheDirectory() {
  return new Directory(Paths.document, "cache");
}

function fileNameFor(key: string) {
  return `${key.replace(/[^a-zA-Z0-9._-]/g, "_")}.json`;
}

function ensureDirectory(directory: Directory) {
  if (!directory.exists) {
    directory.create({ intermediates: true, idempotent: true });
  }
}

export const cacheStorage: CacheStorage = {
  read(key) {
    try {
      const file = new File(cacheDirectory(), fileNameFor(key));
      return file.exists ? file.textSync() : null;
    } catch {
      console.warn("[cache] Failed to read persisted cache", { key });
      return null;
    }
  },
  write(key, value) {
    const directory = cacheDirectory();
    const name = fileNameFor(key);
    const temp = new File(directory, `${name}.tmp`);
    try {
      ensureDirectory(directory);
      temp.writeSync(value);
      const target = new File(directory, name);
      temp.moveSync(target, { overwrite: true });
    } catch {
      try {
        if (temp.exists) temp.delete();
      } catch {
        // Ignore cleanup failures after a write error.
      }
      console.warn("[cache] Failed to persist cache", { key });
    }
  },
  remove(key) {
    try {
      const file = new File(cacheDirectory(), fileNameFor(key));
      if (file.exists) file.delete();
    } catch {
      console.warn("[cache] Failed to remove persisted cache", { key });
    }
  },
};
