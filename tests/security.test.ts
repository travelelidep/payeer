import { describe, it, expect, beforeEach } from "vitest";
import { IdempotencyStore } from "../src/core/idempotency.js";
import { RateLimiter } from "../src/core/ratelimit.js";
import { audit, getAudit, resetAudit } from "../src/core/audit.js";
import { feePercent, feeTable, REFERRAL_POLICY } from "../src/core/fees.js";

describe("Fee schedule", () => {
  it("exposes one coherent table", () => {
    const table = feeTable();
    expect(feePercent("gateway")).toBe(2);
    expect(feePercent("swap")).toBe(1.5);
    expect(table.platform.map((line) => line.id)).toEqual(["gateway", "swap", "cashback"]);
    expect(table.referral.levels).toBe(1);
    expect(table.referral.maxShareBps).toBe(500);
    expect(REFERRAL_POLICY.sharePercent).toBe(5);
  });
});

describe("IdempotencyStore", () => {
  it("replays the same key with the same fingerprint", () => {
    const store = new IdempotencyStore();
    const fingerprint = store.fingerprint({ amount: 10, currency: "USD" });
    expect(store.get("k", fingerprint).status).toBe("created");

    store.set("k", fingerprint, { id: "pi_1" });
    const replay = store.get<{ id: string }>("k", fingerprint);
    expect(replay.status).toBe("replayed");
    expect(replay.value?.id).toBe("pi_1");
  });

  it("rejects a key reused with a different body", () => {
    const store = new IdempotencyStore();
    const fingerprint = store.fingerprint({ amount: 10 });
    store.set("k", fingerprint, { id: "pi_1" });

    const conflict = store.get("k", store.fingerprint({ amount: 99 }));
    expect(conflict.status).toBe("conflict");
  });

  it("expires entries after the TTL", async () => {
    const store = new IdempotencyStore(1);
    const fingerprint = store.fingerprint({ amount: 10 });
    store.set("k", fingerprint, { id: "pi_1" });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(store.get("k", fingerprint).status).toBe("created");
  });
});

describe("RateLimiter", () => {
  it("allows up to the limit inside the window", () => {
    const limiter = new RateLimiter(2, 60_000);
    expect(limiter.allow("ip")).toBe(true);
    expect(limiter.allow("ip")).toBe(true);
    expect(limiter.allow("ip")).toBe(false);
    expect(limiter.allow("other")).toBe(true);
  });
});

describe("Audit log", () => {
  beforeEach(() => resetAudit());

  it("appends and reads entries newest first", () => {
    audit({ actor: "ip", action: "payment.create", outcome: "ok" });
    audit({ actor: "ip", action: "webhook.receive", outcome: "denied" });

    const entries = getAudit(10);
    expect(entries).toHaveLength(2);
    expect(entries[0].action).toBe("webhook.receive");
    expect(entries[1].action).toBe("payment.create");
  });
});
