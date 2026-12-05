export function readCache<T>(key: string): T | null {
  const value = localStorage.getItem(`fatness.cache.${key}`);
  return value ? (JSON.parse(value) as T) : null;
}

export function writeCache<T>(key: string, value: T) {
  localStorage.setItem(`fatness.cache.${key}`, JSON.stringify(value));
}

