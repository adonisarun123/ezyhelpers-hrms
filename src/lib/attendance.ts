import "server-only";
import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Employee } from "@/db/schema";
import { classifyDay, payWindow, payrollSummary, summarize, type DayInput, type DayKind, type LeaveDay, type MonthSummary } from "./attendance-calc";
import { daysBetween, monthBounds, weekday } from "./dates";
import { getStatutorySettings } from "./settings";

/**
 * Weekly offs and holidays between two dates. `holidays` are company-wide;
 * `holidaysFor(officeId)` adds that office's own holidays (regional festivals).
 */
export async function calendarContext(from: string, to: string) {
  const s = await getStatutorySettings();
  const [hol, officeHol] = await Promise.all([
    db.select().from(schema.holidays).where(and(gte(schema.holidays.date, from), lte(schema.holidays.date, to))),
    db.select().from(schema.officeHolidays).where(and(gte(schema.officeHolidays.date, from), lte(schema.officeHolidays.date, to))),
  ]);
  const holidays = new Set(hol.map((h) => h.date));
  const holidayNames = new Map(hol.map((h) => [h.date, h.name]));
  const byOffice = new Map<number, Map<string, string>>();
  for (const h of officeHol) {
    const m = byOffice.get(h.officeId) ?? new Map<string, string>();
    m.set(h.date, h.name);
    byOffice.set(h.officeId, m);
  }
  const cache = new Map<number, Set<string>>();
  const holidaysFor = (officeId: number | null | undefined) => {
    if (!officeId || !byOffice.has(officeId)) return holidays;
    if (!cache.has(officeId)) cache.set(officeId, new Set([...holidays, ...byOffice.get(officeId)!.keys()]));
    return cache.get(officeId)!;
  };
  const holidayName = (officeId: number | null | undefined, date: string) =>
    holidayNames.get(date) ?? (officeId ? byOffice.get(officeId)?.get(date) : undefined);
  return { weeklyOff: s.weeklyOff, holidays, holidayNames, holidaysFor, holidayName };
}

/**
 * Approved leave per employee per day, within [from, to]. Pass a function for
 * `holidays` to use each employee's own office holidays.
 */
export async function approvedLeaveDays(
  employeeIds: number[], from: string, to: string, weeklyOff: number[],
  holidays: Set<string> | ((employeeId: number) => Set<string>),
) {
  const holFor = typeof holidays === "function" ? holidays : () => holidays;
  const out = new Map<number, Map<string, LeaveDay & { code: string; part: string | null }>>();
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
      if (weeklyOff.includes(weekday(d)) || holFor(r.employeeId).has(d)) continue;
      m.set(d, { date: d, paid, halfDay: r.halfDay, code, part: r.halfDayPart });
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
  const officeOf = new Map(staff.map((e) => [e.id, e.officeId]));
  const leaves = await approvedLeaveDays(ids, first, last, cal.weeklyOff, (id) => cal.holidaysFor(officeOf.get(id)));
  const marks = await attendanceMarks(ids, first, last);
  const out = new Map<number, MonthSummary>();
  for (const e of staff) {
    const x: DayInput = {
      marks: marks.get(e.id) ?? new Map(),
      leaves: leaves.get(e.id) ?? new Map(),
      holidays: cal.holidaysFor(e.officeId),
      weeklyOff: cal.weeklyOff,
      dateOfJoining: e.dateOfJoining,
      dateOfExit: e.dateOfExit,
    };
    out.set(e.id, summarize(first, last, x));
  }
  return out;
}

/**
 * Attendance totals for a month's pay, using the attendance period set in
 * Settings (calendar month, or e.g. 26th to 25th). `lop` is the unpaid days.
 */
export async function payrollSummaries(staff: Employee[], year: number, month: number) {
  const s = await getStatutorySettings();
  const window = payWindow(year, month, s.attendanceCutoffDay);
  const monthRange = monthBounds(year, month);
  const from = window.first < monthRange.first ? window.first : monthRange.first;
  const to = window.last > monthRange.last ? window.last : monthRange.last;
  const ids = staff.map((e) => e.id);
  const cal = await calendarContext(from, to);
  const officeOf = new Map(staff.map((e) => [e.id, e.officeId]));
  const leaves = await approvedLeaveDays(ids, from, to, cal.weeklyOff, (id) => cal.holidaysFor(officeOf.get(id)));
  const marks = await attendanceMarks(ids, from, to);
  const out = new Map<number, MonthSummary>();
  for (const e of staff) {
    out.set(e.id, payrollSummary(window, monthRange, {
      marks: marks.get(e.id) ?? new Map(),
      leaves: leaves.get(e.id) ?? new Map(),
      holidays: cal.holidaysFor(e.officeId),
      weeklyOff: cal.weeklyOff,
      dateOfJoining: e.dateOfJoining,
      dateOfExit: e.dateOfExit,
    }));
  }
  return { window, summaries: out };
}

export type DayCell = { date: string; kind: DayKind; holiday?: string; leaveCode?: string; future: boolean };

/** Every day of a month for one person, classified, plus the month's totals. */
export async function personMonth(e: Employee, year: number, month: number, today: string) {
  const { first, last } = monthBounds(year, month);
  const cal = await calendarContext(first, last);
  const hol = cal.holidaysFor(e.officeId);
  const leaves = (await approvedLeaveDays([e.id], first, last, cal.weeklyOff, hol)).get(e.id) ?? new Map();
  const marks = (await attendanceMarks([e.id], first, last)).get(e.id) ?? new Map();
  const x: DayInput = { marks, leaves, holidays: hol, weeklyOff: cal.weeklyOff, dateOfJoining: e.dateOfJoining, dateOfExit: e.dateOfExit };
  const days: DayCell[] = daysBetween(first, last).map((d) => {
    const kind = classifyDay(d, x);
    return { date: d, kind, holiday: kind === "holiday" ? cal.holidayName(e.officeId, d) : undefined, leaveCode: leaves.get(d)?.code, future: d > today };
  });
  // Totals count only days up to today, so the current month isn't padded with future "present" days.
  const upTo = last < today ? last : today < first ? null : today;
  const summary = upTo ? summarize(first, upTo, x) : null;
  return { days, summary };
}

/** Month totals for the last `count` months (newest first), up to today. */
export async function personHistory(e: Employee, today: string, count = 6) {
  const [ty, tm] = today.split("-").map(Number);
  const out: { year: number; month: number; summary: MonthSummary }[] = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(Date.UTC(ty, tm - 1 - i, 1));
    const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
    const { first, last } = monthBounds(y, m);
    if (e.dateOfJoining && last < e.dateOfJoining) break;
    if (e.dateOfExit && first > e.dateOfExit) continue;
    const cal = await calendarContext(first, last);
    const hol = cal.holidaysFor(e.officeId);
    const leaves = (await approvedLeaveDays([e.id], first, last, cal.weeklyOff, hol)).get(e.id) ?? new Map();
    const marks = (await attendanceMarks([e.id], first, last)).get(e.id) ?? new Map();
    const upTo = last < today ? last : today;
    out.push({ year: y, month: m, summary: summarize(first, upTo, { marks, leaves, holidays: hol, weeklyOff: cal.weeklyOff, dateOfJoining: e.dateOfJoining, dateOfExit: e.dateOfExit }) });
  }
  return out;
}
