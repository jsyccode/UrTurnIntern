// A tiny per-key TTL cache wrapping an async health/status check, so a burst
// of repeated status checks (e.g. reopening a page) doesn't each force a real
// network round-trip just to answer the same yes/no question. Call
// `invalidate(key)` after any action that changes the underlying state
// (connect/disconnect) so it's reflected immediately instead of waiting out
// the TTL.
export function makeHealthCache<T>(checkFn: (key: string) => Promise<T>, ttlMs: number) {
  const cache = new Map<string, { value: T; checkedAt: number }>();

  return {
    async get(key: string): Promise<T> {
      const cached = cache.get(key);
      if (cached && Date.now() - cached.checkedAt < ttlMs) {
        return cached.value;
      }
      const value = await checkFn(key);
      cache.set(key, { value, checkedAt: Date.now() });
      return value;
    },
    invalidate(key: string): void {
      cache.delete(key);
    },
  };
}
