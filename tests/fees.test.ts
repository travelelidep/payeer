import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getAddress, parseEther } from "ethers";
import { getMiningFeeConfig, isFreeMiningUser, referralCreditWei } from "../src/mining/fees.js";
import {
  getMiningStats,
  getReferralCredit,
  recordFeePaid,
  recordReferralCredit,
  resetMiningPaymentState,
} from "../src/mining/payments.js";

const RECIPIENT = getAddress("0x000000000000000000000000000000000000dead");
const OWNER = getAddress("0x000000000000000000000000000000000000beef");
const OTHER = getAddress("0x000000000000000000000000000000000000cafe");

describe("Mining fees and referrals", () => {
  beforeEach(() => {
    process.env.MINING_FEE_RECIPIENT = RECIPIENT;
    process.env.MINING_FEE_POL = "0.02";
    process.env.REFERRAL_SHARE_BPS = "500";
    process.env.MINING_FREE_USERS = OWNER;
    process.env.MINING_FEE_CONFIRMATIONS = "1";
    resetMiningPaymentState();
  });

  afterEach(() => {
    delete process.env.MINING_FEE_RECIPIENT;
    delete process.env.MINING_FEE_POL;
    delete process.env.REFERRAL_SHARE_BPS;
    delete process.env.MINING_FREE_USERS;
    delete process.env.MINING_FEE_CONFIRMATIONS;
    resetMiningPaymentState();
  });

  it("loads the fee configuration", () => {
    const config = getMiningFeeConfig();
    expect(config).not.toBeNull();
    expect(config?.recipient).toBe(RECIPIENT);
    expect(config?.feeWei).toBe(parseEther("0.02"));
    expect(config?.feePol).toBe("0.02");
    expect(config?.referralShareBps).toBe(500);
    expect(config?.freeUsers.has(OWNER.toLowerCase())).toBe(true);
    expect(config?.confirmations).toBe(1);
  });

  it("disables fees when the recipient is missing or invalid", () => {
    delete process.env.MINING_FEE_RECIPIENT;
    expect(getMiningFeeConfig()).toBeNull();
    expect(isFreeMiningUser(OTHER)).toBe(true);

    process.env.MINING_FEE_RECIPIENT = "not-an-address";
    expect(getMiningFeeConfig()).toBeNull();
  });

  it("marks only configured wallets as free", () => {
    expect(isFreeMiningUser(OWNER)).toBe(true);
    expect(isFreeMiningUser(OTHER)).toBe(false);
  });

  it("computes the referral share from the configured fee", () => {
    expect(referralCreditWei(parseEther("0.02"), 500)).toBe(parseEther("0.001"));
    expect(referralCreditWei(parseEther("0.02"), 0)).toBe(0n);
  });

  it("caps the referral share at one level / 5%", () => {
    process.env.REFERRAL_SHARE_BPS = "2000";
    expect(getMiningFeeConfig()?.referralShareBps).toBe(500);
    expect(referralCreditWei(parseEther("0.02"), 2000)).toBe(parseEther("0.001"));

    process.env.REFERRAL_SHARE_BPS = "100";
    expect(getMiningFeeConfig()?.referralShareBps).toBe(100);
    expect(referralCreditWei(parseEther("0.02"), 100)).toBe(parseEther("0.0002"));
  });

  it("tracks session fees and referral credits", () => {
    recordFeePaid(parseEther("0.02"));
    recordReferralCredit(OWNER, parseEther("0.004"));

    expect(getMiningStats()).toEqual({ totalFeesWei: parseEther("0.02"), paidClaims: 1 });
    expect(getReferralCredit(OWNER)).toBe(parseEther("0.004"));

    resetMiningPaymentState();
    expect(getMiningStats()).toEqual({ totalFeesWei: 0n, paidClaims: 0 });
    expect(getReferralCredit(OWNER)).toBe(0n);
  });
});
