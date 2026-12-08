import { formatEther, getAddress, isAddress, parseEther } from "ethers";

export interface MiningFeeConfig {
  recipient: string;
  feeWei: bigint;
  feePol: string;
  referralShareBps: number;
  freeUsers: Set<string>;
  confirmations: number;
}

function validBps(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 10_000 ? parsed : fallback;
}

export function getMiningFeeConfig(): MiningFeeConfig | null {
  const recipient = process.env.MINING_FEE_RECIPIENT?.trim();
  if (!recipient || !isAddress(recipient)) return null;

  const feePol = process.env.MINING_FEE_POL?.trim() || "0.02";
  let feeWei: bigint;
  try {
    feeWei = parseEther(feePol);
  } catch {
    return null;
  }
  if (feeWei <= 0n) return null;

  const freeUsers = new Set(
    (process.env.MINING_FREE_USERS || "")
      .split(",")
      .map((entry) => entry.trim())
      .filter((entry) => isAddress(entry))
      .map((entry) => getAddress(entry).toLowerCase())
  );

  return {
    recipient: getAddress(recipient),
    feeWei,
    feePol: formatEther(feeWei),
    referralShareBps: validBps(process.env.REFERRAL_SHARE_BPS, 2000),
    freeUsers,
    confirmations: Math.max(1, Number(process.env.MINING_FEE_CONFIRMATIONS) || 1),
  };
}

export function isFreeMiningUser(user: string): boolean {
  const config = getMiningFeeConfig();
  if (!config) return true;
  if (!isAddress(user)) return false;
  return config.freeUsers.has(getAddress(user).toLowerCase());
}

export function referralCreditWei(feeWei: bigint, shareBps: number): bigint {
  return (feeWei * BigInt(shareBps)) / 10_000n;
}
