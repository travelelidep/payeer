import { randomBytes } from "crypto";
import { getAddress, isAddress, keccak256, toUtf8Bytes } from "ethers";
import { MiningUnits, isAllowedMiningUser } from "./config.js";
import { emptyUnits, getVerifiedUnits, recordVerifiedUnits } from "./rewards.js";
import { MAX_UNITS_PER_CATEGORY, scoreOf } from "./voucher.js";

const DIFFICULTY = 3;
const SESSION_TTL_MS = 2 * 60_000;
const SOLVE_COOLDOWN_MS = 2_500;
const UNITS_PER_SOLVE = 10;

interface WorkSession {
  id: string;
  user: string;
  challenge: string;
  difficulty: number;
  expiresAt: number;
  used: boolean;
}

const sessions = new Map<string, WorkSession>();
const lastSolveAt = new Map<string, number>();

export function resetWork(): void {
  sessions.clear();
  lastSolveAt.clear();
}

function cleanup(): void {
  const now = Date.now();
  for (const [id, session] of sessions) {
    if (session.expiresAt <= now) sessions.delete(id);
  }
  for (const [user, at] of lastSolveAt) {
    if (now - at > 10 * 60_000) lastSolveAt.delete(user);
  }
}

export interface WorkChallenge {
  sessionId: string;
  challenge: string;
  difficulty: number;
  expiresAt: number;
  unitsPerSolve: number;
}

export function createWorkSession(user: string): WorkChallenge | { error: string } {
  if (!isAddress(user)) return { error: "Dirección inválida" };
  if (!isAllowedMiningUser(user)) {
    return { error: "La minería está restringida a la wallet autorizada" };
  }
  cleanup();
  const normalized = getAddress(user).toLowerCase();
  const sessionId = randomBytes(16).toString("hex");
  const challenge = randomBytes(16).toString("hex");
  const expiresAt = Date.now() + SESSION_TTL_MS;
  sessions.set(sessionId, {
    id: sessionId,
    user: normalized,
    challenge,
    difficulty: DIFFICULTY,
    expiresAt,
    used: false,
  });
  return { sessionId, challenge, difficulty: DIFFICULTY, expiresAt, unitsPerSolve: UNITS_PER_SOLVE };
}

export type WorkResult =
  | { ok: true; units: MiningUnits; score: number; gained: number; hash: string }
  | { ok: false; error: string; status: number };

export function solveWorkSession(sessionId: string, user: string, nonce: string): WorkResult {
  if (!isAddress(user)) return { ok: false, error: "Dirección inválida", status: 400 };
  if (!/^[0-9]{1,32}$/.test(nonce)) return { ok: false, error: "Nonce inválido", status: 400 };
  cleanup();

  const session = sessions.get(sessionId);
  if (!session) return { ok: false, error: "Reto expirado o inválido", status: 410 };
  if (session.user !== getAddress(user).toLowerCase()) {
    return { ok: false, error: "El reto no pertenece a esta wallet", status: 403 };
  }
  if (session.used) return { ok: false, error: "Reto ya utilizado", status: 409 };
  if (Date.now() > session.expiresAt) {
    sessions.delete(sessionId);
    return { ok: false, error: "Reto expirado", status: 410 };
  }

  const now = Date.now();
  const last = lastSolveAt.get(session.user) ?? 0;
  if (now - last < SOLVE_COOLDOWN_MS) {
    const wait = Math.ceil((SOLVE_COOLDOWN_MS - (now - last)) / 1000);
    return { ok: false, error: `Espera ${wait} s antes del próximo reto`, status: 429 };
  }

  const hash = keccak256(toUtf8Bytes(`${session.challenge}:${nonce}`));
  if (hash.slice(2, 2 + session.difficulty) !== "0".repeat(session.difficulty)) {
    return { ok: false, error: "Solución inválida", status: 400 };
  }

  const before = getVerifiedUnits(session.user) ?? emptyUnits();
  if (before.call >= MAX_UNITS_PER_CATEGORY) {
    return { ok: false, error: "Límite de unidades alcanzado", status: 409 };
  }

  session.used = true;
  lastSolveAt.set(session.user, now);
  const units = recordVerifiedUnits(session.user, { ...emptyUnits(), call: UNITS_PER_SOLVE });
  const gained = Math.max(0, units.call - before.call);
  return { ok: true, units, score: scoreOf(units), gained, hash };
}
