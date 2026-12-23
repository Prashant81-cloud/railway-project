import type { Request } from "express";
import { AuditLog } from "../models/AuditLog";

export interface AuditEntryInput {
  req?: Request;
  actorId?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  previousValue?: unknown;
  updatedValue?: unknown;
  result?: "SUCCESS" | "FAILURE" | "DENIED";
  reason?: string | null;
}

const SENSITIVE_KEYS = new Set(["password", "passwordHash", "token", "authorization", "hf_token"]);

function sanitize(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(sanitize);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = SENSITIVE_KEYS.has(k.toLowerCase()) ? "[REDACTED]" : sanitize(v);
  }
  return out;
}

export async function recordAudit(input: AuditEntryInput): Promise<void> {
  try {
    if (AuditLog.db.readyState !== 1) return;
    await AuditLog.create({
      actorId: input.actorId ?? input.req?.user?.id ?? null,
      actorEmail: input.actorEmail ?? input.req?.user?.email ?? null,
      actorRole: input.actorRole ?? input.req?.user?.role ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      previousValue: sanitize(input.previousValue),
      updatedValue: sanitize(input.updatedValue),
      result: input.result ?? "SUCCESS",
      reason: input.reason ?? null,
      requestId: input.req?.requestId ?? null,
    });
  } catch (err) {
    console.warn("[audit] Failed to persist audit entry:", (err as Error).message);
  }
}
