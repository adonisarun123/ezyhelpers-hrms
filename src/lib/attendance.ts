import "server-only";
import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Employee } from "@/db/schema";
import { summarize, type DayInput, type LeaveDay, type MonthSummary } from "./attendance-calc";
import { daysBetween, monthBounds, weekday } from "./dates";
import { getStatutorySettings } from "./settings";

export async function calendarContext(from: string, to: string) {
  const s = await getStatutorySettings();
  const hol = await db.select().from(schema.holidays)
    .where(and(gte(schema.holidays.date, from), lte(schema.holidays.date, to)));
  return { weeklyOff: s.weeklyOff, holidays: new Set(hol.map((h) => h.date)), holidayNames: new Map(hol.map((h) => [h.date, h.name])) };
}

/** Approved leave per employee per day, within [from, to]. */
export async function approvedLeaveDays(employeeIds: number[], from: string, to: string, weeklyOff: number[], holidays: Set<string>) {
  const out = new Map<number, Map<string, LeaveDay & { code: string }>>();
  if (!employeeIds.length) return out;
  const rows = await db
    .select({ r: schema.leaveRequests, paid: schema.leaveTypes.paid, code: schema.leaveTypes.code })
    .from(schema.leaveRequests)
    .innerJoin(schema.leaveTypes, eq(schema.leaveRequests.leaveTypeId, schema.leaveTypes.id))
    .where(and(
      inArray(schema.leaveRequests.employeeId, employeeIds),
      eq(schema.leaveRequests.status, "approved"),
      lte(schema.leaveRequests.fromDate, to),
      gte(schema.leaveRequests.toDate, from),
    ));
  for (const { r, paid, code } of rows) {
    const m = out.get(r.employeeId) ?? new Map();
    for (const d of daysBetween(r.fromDate, r.toDate)) {
      if (d < from || d > to) continue;
      if (weeklyOff.includes(weekday(d)) || holidays.has(d)) continue;
      m.set(d, { date: d, paid, halfDay: r.halfDay, code });
    }
    out.set(r.employeeId, m);
  }
  return out;
}

export async function attendanceMarks(employeeIds: number[], from: string, to: string) {
  const out = new Map<number, Map<string, "present" | "absent" | "half_day">>();
  if (!employeeIds.length) return out;
  const rows = await db.select().from(schema.attendance).where(and(
    inArray(schema.attendance.employeeId, employeeIds),
    gte(schema.attendance.date, from),
    lte(schema.attendance.date, to),
  ));
  for (const r of rows) {
    const m = out.get(r.employeeId) ?? new Map();
    m.set(r.date, r.status);
    out.set(r.employeeId, m);
  }
  return out;
}

export async function monthSummaries(staff: Employee[], year: number, month: number) {
  const { first, last } = monthBounds(year, month);
  const ids = staff.map((e) => e.id);
  const cal = await calendarContext(first, last);
  const leaves = await approvedLeaveDays(ids, first, last, cal.weeklyOff, cal.holidays);
  const marks = await attendanceMarks(ids, first, last);
  const out = new Map<number, MonthSummary>();
  for (const e of staff) {
    const x: DayInput = {
      marks: marks.get(e.id) ?? new Map(),
      leaves: leaves.get(e.id) ?? new Map(),
      holidays: cal.holidays,
      weeklyOff: cal.weeklyOff,
      dateOfJoining: e.dateOfJoining,
      dateOfExit: e.dateOfExit,
    };
    out.set(e.id, summarize(first, last, x));
  }
  return out;
}
