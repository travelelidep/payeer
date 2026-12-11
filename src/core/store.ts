import type { Pool } from "pg";

let poolPromise: Promise<Pool | null> | null = null;

export function hasDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

async function getPool(): Promise<Pool | null> {
  if (!hasDatabase()) return null;
  if (!poolPromise) {
    poolPromise = (async () => {
      const { Pool } = await import("pg");
      const pool = new Pool({
        connectionString: process.env.DATABASE_URL,
        ssl: process.env.DATABASE_SSL === "false" ? false : { rejectUnauthorized: false },
      });
      await pool.query(`CREATE TABLE IF NOT EXISTS payeer_kv (
        key text PRIMARY KEY,
        value jsonb NOT NULL,
        expires_at timestamptz
      )`);
      await pool.query(`CREATE TABLE IF NOT EXISTS payeer_audit (
        id bigserial PRIMARY KEY,
        at timestamptz NOT NULL,
        actor text,
        action text NOT NULL,
        subject text,
        outcome text NOT NULL,
        details jsonb
      )`);
      return pool;
    })().catch((error) => {
      console.warn(
        "Database unavailable; using in-memory state only:",
        error instanceof Error ? error.message : error
      );
      return null;
    });
  }
  return poolPromise;
}

export async function kvGet<T>(key: string): Promise<T | null> {
  const pool = await getPool();
  if (!pool) return null;
  const result = await pool.query(
    "SELECT value FROM payeer_kv WHERE key = $1 AND (expires_at IS NULL OR expires_at > now())",
    [key]
  );
  return (result.rows[0]?.value as T | undefined) ?? null;
}

export async function kvSet<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
  const pool = await getPool();
  if (!pool) return;
  const expiresAt = ttlSeconds ? new Date(Date.now() + ttlSeconds * 1000) : null;
  await pool.query(
    `INSERT INTO payeer_kv (key, value, expires_at) VALUES ($1, $2::jsonb, $3)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, expires_at = EXCLUDED.expires_at`,
    [key, JSON.stringify(value), expiresAt]
  );
}

export async function kvDelete(key: string): Promise<void> {
  const pool = await getPool();
  if (!pool) return;
  await pool.query("DELETE FROM payeer_kv WHERE key = $1", [key]);
}

export interface PersistedAuditEntry {
  id: number;
  at: string;
  actor: string;
  action: string;
  subject?: string;
  outcome: string;
  details?: Record<string, unknown>;
}

export async function appendAudit(entry: PersistedAuditEntry): Promise<void> {
  const pool = await getPool();
  if (!pool) return;
  await pool.query(
    `INSERT INTO payeer_audit (at, actor, action, subject, outcome, details)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [
      entry.at,
      entry.actor,
      entry.action,
      entry.subject ?? null,
      entry.outcome,
      entry.details ? JSON.stringify(entry.details) : null,
    ]
  );
}

export async function listPersistedAudit(limit: number): Promise<PersistedAuditEntry[]> {
  const pool = await getPool();
  if (!pool) return [];
  const result = await pool.query(
    `SELECT id, at, actor, action, subject, outcome, details
     FROM payeer_audit ORDER BY id DESC LIMIT $1`,
    [limit]
  );
  return result.rows.map((row) => ({
    ...row,
    at: row.at instanceof Date ? row.at.toISOString() : String(row.at),
  })) as PersistedAuditEntry[];
}

export async function closeStore(): Promise<void> {
  if (!poolPromise) return;
  const pool = await poolPromise;
  await pool?.end();
  poolPromise = null;
}
