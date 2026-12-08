import "server-only";
import { db, schema } from "@/db";
import { getSession } from "./auth";

/**
 * Records a change in the audit log. Never throws: a failed log write must not
 * undo or block the change HR just made, so errors are only reported to the server log.
 */
export async function audit(
  action: string,
  entity: string,
  entityId: string | number | null,
  summary: string,
  details?: Record<string, unknown>,
) {
  try {
    const s = await getSession();
    await db.insert(schema.auditLog).values({
      userId: s?.userId ?? null,
      actor: s?.email ?? "system",
      action,
      entity,
      entityId: entityId === null ? null : String(entityId),
      summary,
      details: details ?? null,
    });
  } catch (e) {
    console.error("audit log write failed", e);
  }
}

/** Field-by-field differences between two records, skipping timestamps. */
export function changes(before: Record<string, unknown>, after: Record<string, unknown>, mask: string[] = []) {
  const out: Record<string, { from: unknown; to: unknown }> = {};
  for (const k of Object.keys(after)) {
    if (k === "updatedAt" || k === "createdAt") continue;
    const a = before[k] ?? null, b = after[k] ?? null;
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      out[k] = mask.includes(k) ? { from: a ? "(set)" : null, to: b ? "(changed)" : null } : { from: a, to: b };
    }
  }
  return out;
}
