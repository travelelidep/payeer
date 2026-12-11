import { createHmac, timingSafeEqual } from "crypto";
import { MiningUnits } from "./config.js";
import { MAX_UNITS_PER_CATEGORY } from "./voucher.js";
import { kvDelete, kvGet, kvSet } from "../core/store.js";

export type UnitsMode = "verified" | "client";

const UNIT_NAMES = ["relay", "store", "uptime", "call", "reputation"] as const;
const MAX_LEDGER_UNITS_PER_CATEGORY = MAX_UNITS_PER_CATEGORY;

/**
 * Production must verify units on the server. "client" exists only for local
 * development and is refused unless explicitly enabled.
 */
export function getUnitsMode(): UnitsMode {
  return process.env.MINING_UNITS_MODE === "client" ? "client" : "verified";
}

export function getReportSecret(): string | null {
  const secret = process.env.MINING_REPORT_SECRET?.trim();
  return secret && secret.length >= 16 ? secret : null;
}

export function emptyUnits(): MiningUnits {
  return { relay: 0, store: 0, uptime: 0, call: 0, reputation: 0 };
}

function clamp(value: number, max: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(Math.floor(value), max);
}

export function normalizeUnits(units: MiningUnits): MiningUnits {
  return {
    relay: clamp(units.relay, MAX_LEDGER_UNITS_PER_CATEGORY),
    store: clamp(units.store, MAX_LEDGER_UNITS_PER_CATEGORY),
    uptime: clamp(units.uptime, MAX_LEDGER_UNITS_PER_CATEGORY),
    call: clamp(units.call, MAX_LEDGER_UNITS_PER_CATEGORY),
    reputation: clamp(units.reputation, MAX_LEDGER_UNITS_PER_CATEGORY),
  };
}

export function addUnits(a: MiningUnits, b: MiningUnits): MiningUnits {
  return {
    relay: a.relay + b.relay,
    store: a.store + b.store,
    uptime: a.uptime + b.uptime,
    call: a.call + b.call,
    reputation: a.reputation + b.reputation,
  };
}

export function subtractUnits(a: MiningUnits, b: MiningUnits): MiningUnits {
  return {
    relay: Math.max(0, a.relay - b.relay),
    store: Math.max(0, a.store - b.store),
    uptime: Math.max(0, a.uptime - b.uptime),
    call: Math.max(0, a.call - b.call),
    reputation: Math.max(0, a.reputation - b.reputation),
  };
}

export function hasUnits(units: MiningUnits): boolean {
  return UNIT_NAMES.some((name) => units[name] > 0);
}

export function reportMessage(user: string, nonce: string, units: MiningUnits): string {
  return [
    user.toLowerCase(),
    nonce,
    units.relay,
    units.store,
    units.uptime,
    units.call,
    units.reputation,
  ].join(":");
}

export function signReport(user: string, nonce: string, units: MiningUnits): string | null {
  const secret = getReportSecret();
  if (!secret) return null;
  return createHmac("sha256", secret).update(reportMessage(user, nonce, units)).digest("hex");
}

export function verifyReport(
  user: string,
  nonce: string,
  units: MiningUnits,
  signature: string
): boolean {
  const secret = getReportSecret();
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(reportMessage(user, nonce, units)).digest("hex");
  const expectedBuf = Buffer.from(expected);
  const providedBuf = Buffer.from(signature.trim().toLowerCase());
  return expectedBuf.length === providedBuf.length && timingSafeEqual(expectedBuf, providedBuf);
}

interface LedgerEntry {
  units: MiningUnits;
  updatedAt: number;
}

const ledger = new Map<string, LedgerEntry>();

function ledgerKey(user: string): string {
  return user.toLowerCase();
}

export function recordVerifiedUnits(user: string, units: MiningUnits): MiningUnits {
  const key = ledgerKey(user);
  const current = ledger.get(key)?.units ?? emptyUnits();
  const next = normalizeUnits(addUnits(current, normalizeUnits(units)));
  const entry: LedgerEntry = { units: next, updatedAt: Date.now() };
  ledger.set(key, entry);
  void kvSet(`mining:units:${key}`, entry).catch(() => undefined);
  return { ...next };
}

export function getVerifiedUnits(user: string): MiningUnits | null {
  const entry = ledger.get(ledgerKey(user));
  return entry ? { ...entry.units } : null;
}

export async function loadVerifiedUnits(user: string): Promise<MiningUnits | null> {
  const memory = getVerifiedUnits(user);
  if (memory) return memory;
  const stored = await kvGet<LedgerEntry>(`mining:units:${ledgerKey(user)}`).catch(() => null);
  if (!stored?.units) return null;
  ledger.set(ledgerKey(user), stored);
  return { ...stored.units };
}

export function consumeVerifiedUnits(user: string, units: MiningUnits): void {
  const key = ledgerKey(user);
  const current = ledger.get(key);
  if (!current) return;
  const remaining = subtractUnits(current.units, units);
  if (!hasUnits(remaining)) {
    ledger.delete(key);
    void kvDelete(`mining:units:${key}`).catch(() => undefined);
    return;
  }
  const entry: LedgerEntry = { units: remaining, updatedAt: Date.now() };
  ledger.set(key, entry);
  void kvSet(`mining:units:${key}`, entry).catch(() => undefined);
}

export function resetRewards(): void {
  ledger.clear();
}
