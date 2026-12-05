import { getUser } from "../auth/session";

function cacheKey(key: string) {
  return `fatness.cache.${getUser()?.id ?? "anonymous"}.${key}`;
}

export function readCache<T>(key: string): T | null {
  const value = localStorage.getItem(cacheKey(key));
  return value ? (JSON.parse(value) as T) : null;
}

export function writeCache<T>(key: string, value: T) {
  localStorage.setItem(cacheKey(key), JSON.stringify(value));
}

export function removeCache(key: string) {
  localStorage.removeItem(cacheKey(key));
}
