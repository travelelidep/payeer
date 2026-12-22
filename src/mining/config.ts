import { Wallet, getAddress, isAddress } from "ethers";

export const MINING_WEIGHTS = {
  relay: 5,
  store: 8,
  uptime: 1,
  call: 10,
  reputation: 3,
} as const;

export type MiningUnitName = keyof typeof MINING_WEIGHTS;

export interface MiningUnits {
  relay: number;
  store: number;
  uptime: number;
  call: number;
  reputation: number;
}

export interface MiningConfig {
  chainId: number;
  contract: string;
  reportSignerKey: string;
  reportSignerAddress: string;
  voucherTtlSeconds: number;
  rewardFactor: string;
  weights: typeof MINING_WEIGHTS;
  version: 1 | 2;
}

export interface MiningPublicConfig {
  chainId: number;
  contract: string;
  rewardFactor: string;
  weights: typeof MINING_WEIGHTS;
  version: 1 | 2;
}

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function isAllowedMiningUser(user: string): boolean {
  const allowed = process.env.MINING_ALLOWED_USER?.trim();
  if (!allowed) return true;
  return isAddress(allowed) && isAddress(user) && getAddress(user) === getAddress(allowed);
}

export function getMiningPublicConfig(): MiningPublicConfig | null {
  const contract = process.env.MINING_CONTRACT?.trim();
  if (!contract || !isAddress(contract)) return null;
  const rewardFactor = process.env.REWARD_FACTOR || "1000000000000000";
  try {
    BigInt(rewardFactor);
  } catch {
    return null;
  }
  return {
    chainId: positiveInt(process.env.CHAIN_ID, 137),
    contract: getAddress(contract),
    rewardFactor,
    weights: MINING_WEIGHTS,
    version: Number(process.env.MINING_CONTRACT_VERSION) === 2 ? 2 : 1,
  };
}

export function getMiningConfig(): MiningConfig | null {
  const contract = process.env.MINING_CONTRACT?.trim();
  const reportSignerKey = process.env.REPORT_SIGNER_KEY?.trim();
  if (!contract || !reportSignerKey || !isAddress(contract)) return null;

  const rewardFactor = process.env.REWARD_FACTOR || "1000000000000000";
  try {
    BigInt(rewardFactor);
    const wallet = new Wallet(reportSignerKey);
    const version = Number(process.env.MINING_CONTRACT_VERSION) === 2 ? 2 : 1;
    return {
      chainId: positiveInt(process.env.CHAIN_ID, 137),
      contract: getAddress(contract),
      reportSignerKey,
      reportSignerAddress: wallet.address,
      voucherTtlSeconds: positiveInt(process.env.VOUCHER_TTL_SECONDS, 600),
      rewardFactor,
      weights: MINING_WEIGHTS,
      version,
    };
  } catch {
    return null;
  }
}
