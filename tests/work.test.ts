import { beforeEach, describe, expect, it } from "vitest";
import { keccak256, toUtf8Bytes } from "ethers";
import { createWorkSession, resetWork, solveWorkSession } from "../src/mining/work.js";
import { getVerifiedUnits, resetRewards } from "../src/mining/rewards.js";
import { MINING_WEIGHTS } from "../src/mining/config.js";
import { capUnitsForScore, scoreOf } from "../src/mining/voucher.js";
import { clearPendingVoucher, loadPendingVoucher, resetPendingVouchers, savePendingVoucher } from "../src/mining/pending.js";

const USER = "0x000000000000000000000000000000000000dEaD";
const OTHER = "0x0000000000000000000000000000000000000001";

function findNonce(challenge: string, difficulty: number): string {
  const prefix = "0".repeat(difficulty);
  for (let nonce = 0; nonce < 2_000_000; nonce += 1) {
    const hash = keccak256(toUtf8Bytes(`${challenge}:${nonce}`));
    if (hash.slice(2, 2 + difficulty) === prefix) return String(nonce);
  }
  throw new Error("No se encontró nonce");
}

function challengeFor(user: string) {
  const challenge = createWorkSession(user);
  if ("error" in challenge) throw new Error(challenge.error);
  return challenge;
}

describe("proof-of-work mining", () => {
  beforeEach(() => {
    delete process.env.MINING_ALLOWED_USER;
    resetWork();
    resetRewards();
  });

  it("acredita unidades solo con una solución válida", () => {
    const challenge = challengeFor(USER);
    const nonce = findNonce(challenge.challenge, challenge.difficulty);
    const result = solveWorkSession(challenge.sessionId, USER, nonce);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.gained).toBe(10);
    expect(result.units.call).toBe(10);
    expect(result.score).toBe(100);
    expect(getVerifiedUnits(USER)?.call).toBe(10);
  });

  it("rechaza un nonce mal formado", () => {
    const challenge = challengeFor(USER);
    const result = solveWorkSession(challenge.sessionId, USER, "abc");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(400);
  });

  it("rechaza una sesión que no pertenece a la wallet", () => {
    const challenge = challengeFor(USER);
    const result = solveWorkSession(challenge.sessionId, OTHER, "0");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(403);
  });

  it("rechaza una sesión inexistente", () => {
    const result = solveWorkSession("deadbeef", USER, "0");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(410);
  });

  it("no permite reutilizar el mismo reto", () => {
    const challenge = challengeFor(USER);
    const nonce = findNonce(challenge.challenge, challenge.difficulty);
    expect(solveWorkSession(challenge.sessionId, USER, nonce).ok).toBe(true);

    const replay = solveWorkSession(challenge.sessionId, USER, nonce);
    expect(replay.ok).toBe(false);
    if (!replay.ok) expect(replay.status).toBe(409);
  });

  it("aplica un cooldown entre retos", () => {
    const first = challengeFor(USER);
    const nonce = findNonce(first.challenge, first.difficulty);
    expect(solveWorkSession(first.sessionId, USER, nonce).ok).toBe(true);

    const second = challengeFor(USER);
    const blocked = solveWorkSession(second.sessionId, USER, "0");
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.status).toBe(429);
  });
});

describe("pending vouchers", () => {
  beforeEach(() => {
    resetPendingVouchers();
  });

  it("guarda, carga y limpia un vale pendiente", async () => {
    const voucher = {
      user: USER,
      reportHash: "0x" + "11".repeat(32),
      units: { relay: 0, store: 0, uptime: 0, call: 10, reputation: 0 },
      deadline: Math.floor(Date.now() / 1000) + 600,
      issuedAt: Date.now(),
    };
    await savePendingVoucher(voucher);
    expect(await loadPendingVoucher(USER)).toEqual(voucher);
    await clearPendingVoucher(USER);
    expect(await loadPendingVoucher(USER)).toBeNull();
  });
});

describe("claim cap", () => {
  it("recorta las unidades al máximo cobrable y deja el resto", () => {
    const units = { relay: 0, store: 0, uptime: 0, call: 100010, reputation: 0 };
    const capped = capUnitsForScore(units, 1_000_000, MINING_WEIGHTS);
    expect(capped.call).toBe(100000);
    expect(scoreOf(capped)).toBe(1_000_000);
    expect(units.call - capped.call).toBe(10);
  });
});
