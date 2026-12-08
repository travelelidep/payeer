import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AbiCoder, Wallet, getAddress, keccak256 } from "ethers";
import { getMiningConfig, isAllowedMiningUser, MINING_WEIGHTS } from "../src/mining/config.js";
import {
  reportHashFor,
  scoreOf,
  signVoucher,
  signVoucherV2,
  validateUnits,
  verifyVoucher,
  verifyVoucherV2,
  voucherDigest,
  voucherDigestV2,
} from "../src/mining/voucher.js";

const SIGNER_KEY = "0x" + "11".repeat(32);
const CONTRACT = getAddress("0x000000000000000000000000000000000000dead");
const USER = getAddress("0x000000000000000000000000000000000000beef");
const REFERRER = getAddress("0x000000000000000000000000000000000000cafe");
const UNITS = { relay: 1, store: 2, uptime: 3, call: 4, reputation: 5 };

describe("Mining vouchers", () => {
  beforeEach(() => {
    process.env.MINING_CONTRACT = CONTRACT;
    process.env.REPORT_SIGNER_KEY = SIGNER_KEY;
    process.env.CHAIN_ID = "137";
    process.env.VOUCHER_TTL_SECONDS = "600";
    delete process.env.MINING_ALLOWED_USER;
    delete process.env.MINING_CONTRACT_VERSION;
  });

  afterEach(() => {
    delete process.env.MINING_CONTRACT;
    delete process.env.REPORT_SIGNER_KEY;
    delete process.env.CHAIN_ID;
    delete process.env.VOUCHER_TTL_SECONDS;
    delete process.env.REWARD_FACTOR;
    delete process.env.MINING_ALLOWED_USER;
    delete process.env.MINING_CONTRACT_VERSION;
  });

  it("loads a valid mining configuration", () => {
    const config = getMiningConfig();
    expect(config).not.toBeNull();
    expect(config?.chainId).toBe(137);
    expect(config?.contract).toBe(CONTRACT);
    expect(config?.reportSignerAddress).toBe(new Wallet(SIGNER_KEY).address);
    expect(config?.weights).toEqual(MINING_WEIGHTS);
    expect(config?.version).toBe(1);
  });

  it("supports the v2 digest with a referrer", () => {
    process.env.MINING_CONTRACT_VERSION = "2";
    const config = getMiningConfig()!;
    expect(config.version).toBe(2);

    const reportHash = reportHashFor(USER, "nonce-v2");
    const deadline = 1_700_000_000;
    const digest = voucherDigestV2(config, USER, REFERRER, reportHash, UNITS, deadline);
    const expected = keccak256(
      AbiCoder.defaultAbiCoder().encode(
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
          USER,
          REFERRER,
          reportHash,
          UNITS.relay,
          UNITS.store,
          UNITS.uptime,
          UNITS.call,
          UNITS.reputation,
          deadline,
        ]
      )
    );
    expect(digest).toBe(expected);

    const voucher = signVoucherV2(config, {
      user: USER,
      referrer: REFERRER,
      reportHash,
      units: UNITS,
    });
    expect(voucher.version).toBe(2);
    expect(voucher.referrer).toBe(REFERRER);
    expect(verifyVoucherV2(config, voucher)).toBe(true);

    const tampered = { ...voucher, referrer: CONTRACT };
    expect(verifyVoucherV2(config, tampered)).toBe(false);
  });

  it("normalizes a self-referrer to the zero address", () => {
    process.env.MINING_CONTRACT_VERSION = "2";
    const config = getMiningConfig()!;
    const reportHash = reportHashFor(USER, "nonce-self");
    const voucher = signVoucherV2(config, {
      user: USER,
      referrer: USER,
      reportHash,
      units: UNITS,
    });
    expect(voucher.referrer).toBe("0x0000000000000000000000000000000000000000");
  });

  it("restricts mining to MINING_ALLOWED_USER when set", () => {
    process.env.MINING_ALLOWED_USER = USER;
    expect(isAllowedMiningUser(USER)).toBe(true);
    expect(isAllowedMiningUser(CONTRACT)).toBe(false);

    process.env.MINING_ALLOWED_USER = "not-an-address";
    expect(isAllowedMiningUser(USER)).toBe(false);

    delete process.env.MINING_ALLOWED_USER;
    expect(isAllowedMiningUser(CONTRACT)).toBe(true);
  });

  it("returns null when the contract or key is missing", () => {
    delete process.env.REPORT_SIGNER_KEY;
    expect(getMiningConfig()).toBeNull();

    process.env.REPORT_SIGNER_KEY = SIGNER_KEY;
    process.env.MINING_CONTRACT = "not-an-address";
    expect(getMiningConfig()).toBeNull();

    process.env.MINING_CONTRACT = CONTRACT;
    process.env.REWARD_FACTOR = "not-a-number";
    expect(getMiningConfig()).toBeNull();
  });

  it("computes the score with the on-chain weights", () => {
    expect(scoreOf(UNITS)).toBe(79);
    expect(scoreOf({ relay: 0, store: 0, uptime: 0, call: 0, reputation: 0 })).toBe(0);
  });

  it("builds the exact digest used by the contract", () => {
    const config = getMiningConfig()!;
    const reportHash = reportHashFor(USER, "nonce-1");
    const deadline = 1_700_000_000;
    const digest = voucherDigest(config, USER, reportHash, UNITS, deadline);

    const expected = keccak256(
      AbiCoder.defaultAbiCoder().encode(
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
          USER,
          reportHash,
          UNITS.relay,
          UNITS.store,
          UNITS.uptime,
          UNITS.call,
          UNITS.reputation,
          deadline,
        ]
      )
    );

    expect(digest).toBe(expected);
  });

  it("signs a voucher that recovers to the report signer", () => {
    const config = getMiningConfig()!;
    const reportHash = reportHashFor(USER, "nonce-1");
    const voucher = signVoucher(config, { user: USER, reportHash, units: UNITS });

    expect(voucher.chainId).toBe(137);
    expect(voucher.contract).toBe(CONTRACT);
    expect(voucher.units).toEqual(UNITS);
    expect(voucher.signature).toMatch(/^0x[0-9a-f]{130}$/i);
    expect(verifyVoucher(config, voucher)).toBe(true);
  });

  it("rejects a tampered voucher", () => {
    const config = getMiningConfig()!;
    const reportHash = reportHashFor(USER, "nonce-1");
    const voucher = signVoucher(config, { user: USER, reportHash, units: UNITS });

    const tampered = { ...voucher, units: { ...UNITS, relay: 999 } };
    expect(verifyVoucher(config, tampered)).toBe(false);
  });

  it("generates deterministic 32-byte report hashes", () => {
    const first = reportHashFor(USER, "nonce-1");
    const second = reportHashFor(USER, "nonce-1");
    expect(first).toBe(second);
    expect(first).toMatch(/^0x[0-9a-f]{64}$/i);
  });

  it("validates unit ranges", () => {
    expect(validateUnits(UNITS)).toEqual(UNITS);
    expect(validateUnits({ ...UNITS, relay: 1.5 })).toBeNull();
    expect(validateUnits({ ...UNITS, relay: -1 })).toBeNull();
    expect(validateUnits({ ...UNITS, relay: 1_000_001 })).toBeNull();
    expect(validateUnits({ relay: 1 })).toBeNull();
  });
});
