export type IdempotencyStatus = "created" | "replayed" | "conflict";

export interface IdempotencyLookup<T> {
  status: IdempotencyStatus;
  value?: T;
}

interface StoredEntry {
  fingerprint: string;
  value: unknown;
  at: number;
}

/**
 * Short-lived, single-instance idempotency cache. The fingerprint prevents a key
 * from being replayed with a different request body.
 */
export class IdempotencyStore {
  private entries = new Map<string, StoredEntry>();

  constructor(
    private readonly ttlMs: number = 24 * 60 * 60 * 1000,
    private readonly maxEntries: number = 5000
  ) {}

  fingerprint(parts: unknown): string {
    return JSON.stringify(parts);
  }

  get<T>(key: string, fingerprint: string): IdempotencyLookup<T> {
    this.prune();
    const stored = this.entries.get(key);
    if (!stored) return { status: "created" };
    if (stored.fingerprint !== fingerprint) return { status: "conflict" };
    return { status: "replayed", value: stored.value as T };
  }

  set(key: string, fingerprint: string, value: unknown): void {
    this.prune();
    if (this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    this.entries.set(key, { fingerprint, value, at: Date.now() });
  }

  clear(): void {
    this.entries.clear();
  }

  private prune(): void {
    const cutoff = Date.now() - this.ttlMs;
    for (const [key, entry] of this.entries) {
      if (entry.at < cutoff) this.entries.delete(key);
    }
  }
}
