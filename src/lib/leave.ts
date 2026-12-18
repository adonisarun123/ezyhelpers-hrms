import "server-only";
import { and, asc, desc, eq, gte, inArray, lte, ne, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import type { LeaveType } from "@/db/schema";
import { timeLabel } from "./permission-calc";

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

/** Permission requests with the employee's name, newest first unless `oldestFirst`. */
export async function permissionRows(where: SQL | undefined, opts: { limit?: number; oldestFirst?: boolean } = {}) {
  const q = db
    .select({ p: schema.permissionRequests, empName: schema.employees.name, empCode: schema.employees.empCode })
    .from(schema.permissionRequests)
    .innerJoin(schema.employees, eq(schema.permissionRequests.employeeId, schema.employees.id))
    .where(where)
    .orderBy(opts.oldestFirst ? asc(schema.permissionRequests.date) : desc(schema.permissionRequests.createdAt));
  return opts.limit ? q.limit(opts.limit) : q;
}

/** Approved permissions on one date, per employee ("10:00 am to 12:00 pm"). */
export async function permissionsOn(employeeIds: number[], date: string) {
  const out = new Map<number, string>();
  if (!employeeIds.length) return out;
  const rows = await db.select().from(schema.permissionRequests).where(and(
    inArray(schema.permissionRequests.employeeId, employeeIds),
    eq(schema.permissionRequests.status, "approved"),
    eq(schema.permissionRequests.date, date),
  ));
  for (const r of rows) {
    const t = `${timeLabel(r.startTime)} to ${timeLabel(r.endTime)}`;
    out.set(r.employeeId, out.has(r.employeeId) ? `${out.get(r.employeeId)}, ${t}` : t);
  }
  return out;
}
