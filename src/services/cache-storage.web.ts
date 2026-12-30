import type { CacheStorage } from "@/features/master-data/list-cache";

const storagePrefix = "tradeledger.cache.";

function getStorage() {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export const cacheStorage: CacheStorage = {
  read(key) {
    try {
      return getStorage()?.getItem(`${storagePrefix}${key}`) ?? null;
    } catch {
      console.warn("[cache] Failed to read persisted cache", { key });
      return null;
    }
  },
  write(key, value) {
    try {
      getStorage()?.setItem(`${storagePrefix}${key}`, value);
    } catch {
      console.warn("[cache] Failed to persist cache", { key });
    }
  },
  remove(key) {
    try {
      getStorage()?.removeItem(`${storagePrefix}${key}`);
    } catch {
      console.warn("[cache] Failed to remove persisted cache", { key });
    }
  },
};
