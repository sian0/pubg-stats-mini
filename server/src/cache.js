/**
 * Small in-memory TTL cache with in-flight de-duplication.
 * A single instance keeps repeated lookups from burning the official API quota.
 */
export class TtlCache {
  constructor({ now = () => Date.now() } = {}) {
    this.now = now;
    this.map = new Map();
    this.inflight = new Map();
  }

  get(key) {
    const entry = this.map.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.map.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key, value, ttlMs) {
    if (!(ttlMs > 0)) return value;
    this.map.set(key, { value, expiresAt: this.now() + ttlMs });
    if (this.map.size > 5000) this.prune();
    return value;
  }

  /**
   * Cache-aside load. Concurrent callers for the same key share one loader run.
   * `null` and `false` are valid cached values (e.g. "player not found").
   */
  async getOrLoad(key, ttlMs, loader) {
    const hit = this.get(key);
    if (hit !== undefined) return hit;

    const pending = this.inflight.get(key);
    if (pending) return pending;

    const run = (async () => {
      try {
        const value = await loader();
        this.set(key, value, ttlMs);
        return value;
      } finally {
        this.inflight.delete(key);
      }
    })();

    this.inflight.set(key, run);
    return run;
  }

  prune() {
    const t = this.now();
    for (const [key, entry] of this.map) {
      if (entry.expiresAt <= t) this.map.delete(key);
    }
  }

  get size() {
    return this.map.size;
  }
}
