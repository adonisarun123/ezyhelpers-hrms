import "server-only";
import { and, asc, eq, gte, inArray, lte, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import type { LeaveType } from "@/db/schema";

export type Balance = { type: LeaveType; quota: number; used: number; pending: number; remaining: number | null };

/** Leave balances for a calendar year, per employee and leave type. */
export async function balances(employeeIds: number[], year: number) {
  const types = await db.select().from(schema.leaveTypes).where(eq(schema.leaveTypes.active, true)).orderBy(asc(schema.leaveTypes.code));
  const out = new Map<number, Balance[]>();
  if (!employeeIds.length) return { types, out };
  const reqs = await db.select().from(schema.leaveRequests).where(and(
    inArray(schema.leaveRequests.employeeId, employeeIds),
    gte(schema.leaveRequests.fromDate, `${year}-01-01`),
    lte(schema.leaveRequests.fromDate, `${year}-12-31`),
  ));
  for (const id of employeeIds) {
    out.set(id, types.map((t) => {
      const mine = reqs.filter((r) => r.employeeId === id && r.leaveTypeId === t.id);
      const used = mine.filter((r) => r.status === "approved").reduce((a, r) => a + r.days, 0);
      const pending = mine.filter((r) => r.status === "pending").reduce((a, r) => a + r.days, 0);
      return { type: t, quota: t.annualQuota, used, pending, remaining: t.annualQuota > 0 ? t.annualQuota - used - pending : null };
    }));
  }
  return { types, out };
}

/** Pending or approved requests of this employee that overlap the dates. */
export async function overlapping(employeeId: number, from: string, to: string, exceptId?: number) {
  const rows = await db.select().from(schema.leaveRequests).where(and(
    eq(schema.leaveRequests.employeeId, employeeId),
    inArray(schema.leaveRequests.status, ["pending", "approved"]),
    lte(schema.leaveRequests.fromDate, to),
    gte(schema.leaveRequests.toDate, from),
    exceptId ? ne(schema.leaveRequests.id, exceptId) : undefined,
  ));
  return rows;
}
