import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  consumeVerifiedUnits,
  emptyUnits,
  getUnitsMode,
  getVerifiedUnits,
  recordVerifiedUnits,
  resetRewards,
  signReport,
  verifyReport,
} from "../src/mining/rewards.js";

const USER = "0x000000000000000000000000000000000000beef";
const UNITS = { relay: 1, store: 2, uptime: 3, call: 4, reputation: 5 };

describe("Server-verified mining rewards", () => {
  beforeEach(() => {
    resetRewards();
    delete process.env.MINING_UNITS_MODE;
    delete process.env.MINING_REPORT_SECRET;
  });

  afterEach(() => {
    resetRewards();
    delete process.env.MINING_UNITS_MODE;
    delete process.env.MINING_REPORT_SECRET;
  });

  it("always uses verified mode", () => {
    expect(getUnitsMode()).toBe("verified");
    process.env.MINING_UNITS_MODE = "client";
    expect(getUnitsMode()).toBe("verified");
  });

  it("records and consumes verified units", () => {
    expect(getVerifiedUnits(USER)).toBeNull();

    recordVerifiedUnits(USER, UNITS);
    expect(getVerifiedUnits(USER)).toEqual(UNITS);

    consumeVerifiedUnits(USER, { relay: 1, store: 1, uptime: 1, call: 1, reputation: 1 });
    expect(getVerifiedUnits(USER)).toEqual({ relay: 0, store: 1, uptime: 2, call: 3, reputation: 4 });

    consumeVerifiedUnits(USER, UNITS);
    expect(getVerifiedUnits(USER)).toBeNull();
  });

  it("accumulates units across reports", () => {
    recordVerifiedUnits(USER, UNITS);
    recordVerifiedUnits(USER, UNITS);
    expect(getVerifiedUnits(USER)).toEqual({ relay: 2, store: 4, uptime: 6, call: 8, reputation: 10 });
  });

  it("verifies HMAC-signed relay reports", () => {
    process.env.MINING_REPORT_SECRET = "0123456789abcdef";
    const signature = signReport(USER, "nonce-1", UNITS);

    expect(signature).toMatch(/^[0-9a-f]{64}$/);
    expect(verifyReport(USER, "nonce-1", UNITS, signature!)).toBe(true);
    expect(verifyReport(USER, "nonce-1", { ...UNITS, call: 99 }, signature!)).toBe(false);
    expect(verifyReport(USER, "nonce-2", UNITS, signature!)).toBe(false);
  });

  it("refuses to sign reports without a strong secret", () => {
    process.env.MINING_REPORT_SECRET = "short";
    expect(signReport(USER, "nonce", UNITS)).toBeNull();
    expect(verifyReport(USER, "nonce", UNITS, "deadbeef")).toBe(false);
  });

  it("returns empty units by default", () => {
    expect(emptyUnits()).toEqual({ relay: 0, store: 0, uptime: 0, call: 0, reputation: 0 });
  });
});
