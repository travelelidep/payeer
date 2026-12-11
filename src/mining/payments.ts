import { Contract, JsonRpcProvider, isHexString } from "ethers";
import { MiningFeeConfig } from "./fees.js";

const MINING_READ_ABI = [
  "function lastClaimAt(address) view returns (uint256)",
  "function claimCooldown() view returns (uint256)",
  "function usedReports(bytes32) view returns (bool)",
];

const usedPayments = new Set<string>();
const referralCredits = new Map<string, bigint>();
let totalFeesWei = 0n;
let paidClaims = 0;

export function getMiningProvider(): JsonRpcProvider {
  return new JsonRpcProvider(process.env.RPC_URL || "https://polygon-bor-rpc.publicnode.com");
}

export interface PaymentCheck {
  ok: boolean;
  error?: string;
  paidWei?: bigint;
}

export async function verifyMiningPayment(
  provider: JsonRpcProvider,
  txHash: string,
  user: string,
  config: MiningFeeConfig
): Promise<PaymentCheck> {
  if (!isHexString(txHash, 32)) return { ok: false, error: "Hash de pago inválido" };

  const key = txHash.toLowerCase();
  if (usedPayments.has(key)) return { ok: false, error: "Ese pago ya fue usado" };
  usedPayments.add(key);

  try {
    const tx = await provider.getTransaction(key);
    if (!tx) {
      usedPayments.delete(key);
      return { ok: false, error: "Pago no encontrado o aún pendiente" };
    }
    if (tx.from.toLowerCase() !== user.toLowerCase()) {
      usedPayments.delete(key);
      return { ok: false, error: "El pago debe venir de tu wallet" };
    }
    if (!tx.to || tx.to.toLowerCase() !== config.recipient.toLowerCase()) {
      usedPayments.delete(key);
      return { ok: false, error: "El pago no fue enviado al destinatario correcto" };
    }
    if (tx.value < config.feeWei) {
      usedPayments.delete(key);
      return { ok: false, error: "Pago insuficiente" };
    }

    const receipt = await provider.getTransactionReceipt(key);
    if (!receipt || receipt.status !== 1) {
      usedPayments.delete(key);
      return { ok: false, error: "Pago no confirmado" };
    }
    const confirmations = await receipt.confirmations();
    if (confirmations < config.confirmations) {
      usedPayments.delete(key);
      return { ok: false, error: "Pago sin confirmaciones suficientes" };
    }

    return { ok: true, paidWei: tx.value };
  } catch {
    usedPayments.delete(key);
    return { ok: false, error: "No se pudo verificar el pago" };
  }
}

export interface EligibilityCheck {
  ok: boolean;
  error?: string;
}

const CLAIM_CAP_ABI = [
  "function maxRewardPerClaim() view returns (uint256)",
  "function rewardFactor() view returns (uint256)",
  "function currentHalving() view returns (uint256)",
];

export interface ClaimCap {
  maxScore: number;
  maxRewardWei: bigint;
}

export async function getClaimCap(
  provider: JsonRpcProvider,
  contractAddress: string
): Promise<ClaimCap | null> {
  try {
    const contract = new Contract(contractAddress, CLAIM_CAP_ABI, provider);
    const [maxReward, factor, halvings] = await Promise.all([
      contract.maxRewardPerClaim(),
      contract.rewardFactor(),
      contract.currentHalving(),
    ]);
    if (factor === 0n || halvings > 255n) return null;
    const maxScoreBig = (maxReward << halvings) / factor;
    const maxScore =
      maxScoreBig > BigInt(Number.MAX_SAFE_INTEGER)
        ? Number.MAX_SAFE_INTEGER
        : Number(maxScoreBig);
    return { maxScore, maxRewardWei: maxReward };
  } catch {
    return null;
  }
}

export async function isReportClaimed(
  provider: JsonRpcProvider,
  contractAddress: string,
  reportHash: string
): Promise<boolean | null> {
  try {
    const contract = new Contract(contractAddress, MINING_READ_ABI, provider);
    return Boolean(await contract.usedReports(reportHash));
  } catch {
    return null;
  }
}

export async function checkClaimEligibility(
  provider: JsonRpcProvider,
  contractAddress: string,
  user: string,
  reportHash: string
): Promise<EligibilityCheck> {
  try {
    const contract = new Contract(contractAddress, MINING_READ_ABI, provider);
    const [used, lastClaim, cooldown, block] = await Promise.all([
      contract.usedReports(reportHash),
      contract.lastClaimAt(user),
      contract.claimCooldown(),
      provider.getBlock("latest"),
    ]);
    if (used) return { ok: false, error: "Ese reporte ya fue cobrado" };
    const nextClaim = Number(lastClaim) + Number(cooldown);
    if (lastClaim > 0n && block && block.timestamp < nextClaim) {
      return { ok: false, error: `Espera ${nextClaim - block.timestamp} s para volver a cobrar` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "No se pudo comprobar el estado del contrato" };
  }
}

export function recordReferralCredit(referrer: string, creditWei: bigint): void {
  const key = referrer.toLowerCase();
  referralCredits.set(key, (referralCredits.get(key) || 0n) + creditWei);
}

export function getReferralCredit(referrer: string): bigint {
  return referralCredits.get(referrer.toLowerCase()) || 0n;
}

export function recordFeePaid(amountWei: bigint): void {
  totalFeesWei += amountWei;
  paidClaims += 1;
}

export function getMiningStats(): { totalFeesWei: bigint; paidClaims: number } {
  return { totalFeesWei, paidClaims };
}

export function resetMiningPaymentState(): void {
  usedPayments.clear();
  referralCredits.clear();
  totalFeesWei = 0n;
  paidClaims = 0;
}
