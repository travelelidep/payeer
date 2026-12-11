import { MiningUnits } from "./config.js";
import { kvDelete, kvGet, kvSet } from "../core/store.js";

export interface PendingVoucher {
  user: string;
  reportHash: string;
  units: MiningUnits;
  deadline: number;
  issuedAt: number;
}

const pending = new Map<string, PendingVoucher>();

function pendingKey(user: string): string {
  return `mining:pending:${user.toLowerCase()}`;
}

export async function loadPendingVoucher(user: string): Promise<PendingVoucher | null> {
  const key = pendingKey(user);
  const memory = pending.get(key);
  if (memory) return memory;
  const stored = await kvGet<PendingVoucher>(key).catch(() => null);
  if (stored) pending.set(key, stored);
  return stored ?? null;
}

export async function savePendingVoucher(voucher: PendingVoucher): Promise<void> {
  const key = pendingKey(voucher.user);
  pending.set(key, voucher);
  await kvSet(key, voucher).catch(() => undefined);
}

export async function clearPendingVoucher(user: string): Promise<void> {
  const key = pendingKey(user);
  pending.delete(key);
  await kvDelete(key).catch(() => undefined);
}

export function resetPendingVouchers(): void {
  pending.clear();
}
