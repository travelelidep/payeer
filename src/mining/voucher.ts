import {
  AbiCoder,
  Wallet,
  getAddress,
  isAddress,
  isHexString,
  keccak256,
  recoverAddress,
  toUtf8Bytes,
} from "ethers";
import { MINING_WEIGHTS, MiningConfig, MiningUnitName, MiningUnits } from "./config.js";

export const MAX_UNITS_PER_CATEGORY = 1_000_000;

const UNIT_NAMES = Object.keys(MINING_WEIGHTS) as MiningUnitName[];

export interface Voucher {
  chainId: number;
  contract: string;
  user: string;
  reportHash: string;
  units: MiningUnits;
  deadline: number;
  signature: string;
}

export function scoreOf(units: MiningUnits): number {
  return UNIT_NAMES.reduce((total, name) => total + units[name] * MINING_WEIGHTS[name], 0);
}

export function capUnitsForScore(
  units: MiningUnits,
  maxScore: number,
  weights: typeof MINING_WEIGHTS
): MiningUnits {
  const capped: MiningUnits = { relay: 0, store: 0, uptime: 0, call: 0, reputation: 0 };
  let remaining = Math.max(0, Math.floor(maxScore));
  for (const name of UNIT_NAMES) {
    const weight = weights[name];
    const take = Math.min(units[name], Math.floor(remaining / weight));
    capped[name] = take;
    remaining -= take * weight;
  }
  return capped;
}

export function validateUnits(value: unknown): MiningUnits | null {
  if (!value || typeof value !== "object") return null;
  const source = value as Record<string, unknown>;
  const units = {} as MiningUnits;

  for (const name of UNIT_NAMES) {
    const raw = source[name];
    if (typeof raw !== "number" || !Number.isSafeInteger(raw) || raw < 0 || raw > MAX_UNITS_PER_CATEGORY) {
      return null;
    }
    units[name] = raw;
  }

  return units;
}

export function reportHashFor(peerId: string, nonce: string): string {
  return keccak256(toUtf8Bytes(peerId + ":" + nonce));
}

export function voucherDigest(
  config: MiningConfig,
  user: string,
  reportHash: string,
  units: MiningUnits,
  deadline: number
): string {
  const encoded = AbiCoder.defaultAbiCoder().encode(
    [
      "uint256",
      "address",
      "address",
      "bytes32",
      "uint256",
      "uint256",
      "uint256",
      "uint256",
      "uint256",
      "uint256",
    ],
    [
      config.chainId,
      config.contract,
      getAddress(user),
      reportHash,
      units.relay,
      units.store,
      units.uptime,
      units.call,
      units.reputation,
      deadline,
    ]
  );
  return keccak256(encoded);
}

export function signVoucher(
  config: MiningConfig,
  params: { user: string; reportHash: string; units: MiningUnits; deadline?: number }
): Voucher {
  if (!isAddress(params.user)) throw new Error("Invalid user address");
  if (!isHexString(params.reportHash, 32)) throw new Error("Invalid report hash");

  const deadline = params.deadline ?? Math.floor(Date.now() / 1000) + config.voucherTtlSeconds;
  const digest = voucherDigest(config, params.user, params.reportHash, params.units, deadline);
  const signature = new Wallet(config.reportSignerKey).signingKey.sign(digest).serialized;

  return {
    chainId: config.chainId,
    contract: config.contract,
    user: getAddress(params.user),
    reportHash: params.reportHash,
    units: params.units,
    deadline,
    signature,
  };
}

export function verifyVoucher(config: MiningConfig, voucher: Voucher): boolean {
  const digest = voucherDigest(config, voucher.user, voucher.reportHash, voucher.units, voucher.deadline);
  return (
    recoverAddress(digest, voucher.signature).toLowerCase() ===
    config.reportSignerAddress.toLowerCase()
  );
}

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

export interface VoucherV2 extends Voucher {
  version: 2;
  referrer: string;
}

export function voucherDigestV2(
  config: MiningConfig,
  user: string,
  referrer: string,
  reportHash: string,
  units: MiningUnits,
  deadline: number
): string {
  const encoded = AbiCoder.defaultAbiCoder().encode(
    [
      "uint256",
      "address",
      "address",
      "address",
      "bytes32",
      "uint256",
      "uint256",
      "uint256",
      "uint256",
      "uint256",
      "uint256",
    ],
    [
      config.chainId,
      config.contract,
      getAddress(user),
      getAddress(referrer),
      reportHash,
      units.relay,
      units.store,
      units.uptime,
      units.call,
      units.reputation,
      deadline,
    ]
  );
  return keccak256(encoded);
}

export function signVoucherV2(
  config: MiningConfig,
  params: {
    user: string;
    referrer?: string;
    reportHash: string;
    units: MiningUnits;
    deadline?: number;
  }
): VoucherV2 {
  if (!isAddress(params.user)) throw new Error("Invalid user address");
  if (!isHexString(params.reportHash, 32)) throw new Error("Invalid report hash");

  const user = getAddress(params.user);
  const candidate =
    params.referrer && isAddress(params.referrer) ? getAddress(params.referrer) : ZERO_ADDRESS;
  const referrer = candidate.toLowerCase() === user.toLowerCase() ? ZERO_ADDRESS : candidate;
  const deadline = params.deadline ?? Math.floor(Date.now() / 1000) + config.voucherTtlSeconds;
  const digest = voucherDigestV2(config, user, referrer, params.reportHash, params.units, deadline);
  const signature = new Wallet(config.reportSignerKey).signingKey.sign(digest).serialized;

  return {
    chainId: config.chainId,
    contract: config.contract,
    user,
    referrer,
    reportHash: params.reportHash,
    units: params.units,
    deadline,
    signature,
    version: 2,
  };
}

export function verifyVoucherV2(config: MiningConfig, voucher: VoucherV2): boolean {
  const digest = voucherDigestV2(
    config,
    voucher.user,
    voucher.referrer,
    voucher.reportHash,
    voucher.units,
    voucher.deadline
  );
  return (
    recoverAddress(digest, voucher.signature).toLowerCase() ===
    config.reportSignerAddress.toLowerCase()
  );
}
