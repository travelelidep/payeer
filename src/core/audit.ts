import { appendAudit, listPersistedAudit } from "./store.js";

export type AuditOutcome = "ok" | "error" | "denied";

export interface AuditEntry {
  id: number;
  at: string;
  actor: string;
  action: string;
  subject?: string;
  outcome: AuditOutcome;
  details?: Record<string, unknown>;
}

export interface AuditInput {
  actor: string;
  action: string;
  subject?: string;
  outcome: AuditOutcome;
  details?: Record<string, unknown>;
}

const MAX_ENTRIES = 2000;
const entries: AuditEntry[] = [];
let nextId = 1;

export function audit(input: AuditInput): AuditEntry {
  const entry: AuditEntry = {
    id: nextId++,
    at: new Date().toISOString(),
    actor: input.actor,
    action: input.action,
    subject: input.subject,
    outcome: input.outcome,
    details: input.details,
  };

  entries.push(entry);
  if (entries.length > MAX_ENTRIES) entries.splice(0, entries.length - MAX_ENTRIES);

  void appendAudit(entry).catch((error) => {
    console.warn("Audit persistence failed:", error instanceof Error ? error.message : error);
  });

  return entry;
}

export function getAudit(limit = 100): AuditEntry[] {
  const size = Math.max(1, Math.min(limit, MAX_ENTRIES));
  return entries.slice(-size).reverse();
}

export async function getAuditMerged(limit = 100): Promise<AuditEntry[]> {
  const persisted = await listPersistedAudit(limit).catch(() => []);
  return persisted.length ? (persisted as AuditEntry[]) : getAudit(limit);
}

export function resetAudit(): void {
  entries.length = 0;
  nextId = 1;
}
