import "server-only";
import { and, arrayContains, arrayOverlaps, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { cleanRoles } from "@/lib/permissions";

/** Active logins that can sit on an interview panel (Admin, HR or Manager). */
export async function panelOptions() {
  const rows = await db.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email, roles: schema.users.roles })
    .from(schema.users)
    .where(and(eq(schema.users.active, true), arrayOverlaps(schema.users.roles, ["admin", "hr", "manager"])));
  return rows
    .map((u) => ({ id: u.id, label: u.name || u.email, roles: cleanRoles(u.roles) }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** Display names for panel user ids. */
export async function panelNames(ids: number[]) {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map<number, string>();
  const rows = await db.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email })
    .from(schema.users).where(inArray(schema.users.id, unique));
  return new Map(rows.map((r) => [r.id, r.name || r.email]));
}

export async function isOnPanel(userId: number, interviewId: number) {
  const [row] = await db.select({ id: schema.interviews.id }).from(schema.interviews)
    .where(and(eq(schema.interviews.id, interviewId), arrayContains(schema.interviews.panelUserIds, [userId])));
  return !!row;
}

/** True if the user is on the panel of any interview for this candidate (lets them open the CV). */
export async function onPanelForCandidate(userId: number, candidateId: number) {
  const [row] = await db.select({ id: schema.interviews.id }).from(schema.interviews)
    .innerJoin(schema.applications, eq(schema.interviews.applicationId, schema.applications.id))
    .where(and(eq(schema.applications.candidateId, candidateId), arrayContains(schema.interviews.panelUserIds, [userId])))
    .limit(1);
  return !!row;
}
