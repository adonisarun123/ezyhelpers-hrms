import "server-only";
import { and, asc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { approvedLeaveDays, attendanceMarks, calendarContext } from "@/lib/attendance";
import { upcomingCelebrations } from "@/lib/celebrations";
import { monthBounds, parseIso, todayIst, weekday } from "@/lib/dates";
import { permissionsOn } from "@/lib/leave";
import { linkBase } from "@/lib/links";
import type { Email } from "@/lib/mail/layout";
import { getEmailSettings, queueEmails } from "@/lib/mail/outbox";
import { cannotSend } from "@/lib/mail/rules";
import { officeNames } from "@/lib/people";
import { getStatutorySettings } from "@/lib/settings";
import { addDays, buildReport, reportKey, reportPeriod, reportsDue, type ComingUp, type Report, type ReportKind } from "./build";
import { renderReport } from "./render";

type Staff = typeof schema.employees.$inferSelect;

/** Leave, holidays, birthdays, work anniversaries, joiners, leavers and probation ends between two dates. */
async function comingUp(active: Staff[], from: string, to: string, leaveAfter: string): Promise<ComingUp[]> {
  const out: ComingUp[] = [];
  const within = (d: string | null): d is string => !!d && d >= from && d <= to;
  const [leave, hol, officeHol, offices] = await Promise.all([
    db.select({ from: schema.leaveRequests.fromDate, to: schema.leaveRequests.toDate, name: schema.employees.name, type: schema.leaveTypes.name, half: schema.leaveRequests.halfDay })
      .from(schema.leaveRequests)
      .innerJoin(schema.employees, eq(schema.leaveRequests.employeeId, schema.employees.id))
      .innerJoin(schema.leaveTypes, eq(schema.leaveRequests.leaveTypeId, schema.leaveTypes.id))
      .where(and(eq(schema.leaveRequests.status, "approved"), eq(schema.employees.status, "active"),
        gte(schema.leaveRequests.fromDate, leaveAfter), lte(schema.leaveRequests.fromDate, to))),
    db.select().from(schema.holidays).where(and(gte(schema.holidays.date, from), lte(schema.holidays.date, to))),
    db.select().from(schema.officeHolidays).where(and(gte(schema.officeHolidays.date, from), lte(schema.officeHolidays.date, to))),
    officeNames(),
  ]);
  const short = (d: string) => parseIso(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
  for (const l of leave) out.push({ date: l.from, what: `${l.name} on ${l.half ? "half-day " : ""}${l.type}${l.to !== l.from ? ` until ${short(l.to)}` : ""}` });
  for (const h of hol) out.push({ date: h.date, what: `Holiday, ${h.name}` });
  for (const h of officeHol) out.push({ date: h.date, what: `Holiday at ${offices.get(h.officeId) ?? "one office"}, ${h.name}` });
  const span = Math.round((parseIso(to).getTime() - parseIso(from).getTime()) / 86400000);
  for (const c of upcomingCelebrations(active, from, span)) {
    out.push({ date: c.date, what: c.kind === "birthday" ? `${c.name}'s birthday` : `${c.name} completes ${c.years} year${c.years === 1 ? "" : "s"} with us` });
  }
  for (const e of active) {
    if (within(e.dateOfJoining)) out.push({ date: e.dateOfJoining, what: `${e.name} joins` });
    if (within(e.dateOfExit)) out.push({ date: e.dateOfExit, what: `${e.name}'s last day` });
    if (e.employmentType === "probation" && within(e.probationEndDate)) out.push({ date: e.probationEndDate, what: `${e.name}'s probation ends` });
  }
  return out;
}

export async function loadReport(kind: ReportKind, today = todayIst()): Promise<Report> {
  const { from, to } = reportPeriod(kind, today);
  const all = await db.select().from(schema.employees).orderBy(asc(schema.employees.name));
  const active = all.filter((e) => e.status === "active");
  // Everyone employed for any part of the period, including people who left during it.
  const staff = all.filter((e) => (!e.dateOfJoining || e.dateOfJoining <= to)
    && (e.dateOfExit ? e.dateOfExit >= from : e.status === "active"));
  const ids = staff.map((e) => e.id);
  const officeOf = new Map(staff.map((e) => [e.id, e.officeId]));
  const cal = await calendarContext(from, to);
  const count = (t: typeof schema.leaveRequests | typeof schema.permissionRequests) =>
    db.select({ n: sql<number>`count(*)::int` }).from(t).where(eq(t.status, "pending"));
  // Daily lists include today's birthdays; the others start the day after the report's own dates.
  const upFrom = kind === "daily" ? today : addDays(today, kind === "weekly" ? 1 : 0);
  const upTo = kind === "monthly" ? monthBounds(Number(today.slice(0, 4)), Number(today.slice(5, 7))).last : addDays(today, 7);
  const [leaves, marks, perms, [pl], [pp], up, s] = await Promise.all([
    approvedLeaveDays(ids, from, to, cal.weeklyOff, (id) => cal.holidaysFor(officeOf.get(id))),
    attendanceMarks(ids, from, to),
    kind === "daily" ? permissionsOn(ids, to) : new Map<number, string>(),
    count(schema.leaveRequests), count(schema.permissionRequests),
    comingUp(active, upFrom, upTo, kind === "daily" ? addDays(today, 1) : upFrom),
    getStatutorySettings(),
  ]);
  const within = (d: string | null) => !!d && d >= from && d <= to;
  const c = s.attendanceCutoffDay;
  return buildReport({
    kind, from, to,
    people: staff.map((e) => ({
      id: e.id, name: e.name, empCode: e.empCode, permission: perms.get(e.id),
      leaveCode: (d) => leaves.get(e.id)?.get(d)?.code,
      input: {
        marks: marks.get(e.id) ?? new Map(), leaves: leaves.get(e.id) ?? new Map(), holidays: cal.holidaysFor(e.officeId),
        weeklyOff: cal.weeklyOff, dateOfJoining: e.dateOfJoining, dateOfExit: e.dateOfExit,
      },
    })),
    joined: staff.filter((e) => within(e.dateOfJoining)).map((e) => e.name),
    left: staff.filter((e) => within(e.dateOfExit)).map((e) => e.name),
    waiting: pl.n + pp.n, comingUp: up,
    payPeriodNote: kind === "monthly" && c > 0 && c < 28
      ? `This report covers the calendar month. Payroll counts attendance from the ${c + 1}th to the ${c}th, so its loss-of-pay days can differ.` : null,
  });
}

export async function reportEmail(kind: ReportKind, today = todayIst()): Promise<Email> {
  return renderReport(await loadReport(kind, today), await linkBase());
}

/** Queues every report due now. Called hourly; each person gets each report once. */
export async function queueDueReports(now = new Date()): Promise<number> {
  if (cannotSend(process.env)) return 0;
  const ist = new Date(now.getTime() + 5.5 * 3600 * 1000);
  const today = ist.toISOString().slice(0, 10);
  const s = await getEmailSettings();
  if (ist.getUTCHours() < s.reportHour) return 0;
  const cal = await calendarContext(today, today);
  const dayOff = cal.weeklyOff.includes(weekday(today)) || cal.holidays.has(today);
  const recipients = await db.select().from(schema.reportRecipients);
  let queued = 0;
  for (const kind of reportsDue(today, ist.getUTCHours(), s, dayOff)) {
    const { to } = reportPeriod(kind, today);
    const wanted = recipients.filter((r) => r[kind]).map((r) => ({ r, key: reportKey(kind, to, r.email) }));
    if (!wanted.length) continue;
    const done = new Set((await db.select({ k: schema.emailOutbox.dedupeKey }).from(schema.emailOutbox)
      .where(inArray(schema.emailOutbox.dedupeKey, wanted.map((w) => w.key)))).map((x) => x.k));
    const left = wanted.filter((w) => !done.has(w.key));
    if (!left.length) continue;
    const email = await reportEmail(kind, today);
    queued += (await queueEmails(db, left.map(({ r, key }) => ({ kind: `report_${kind}`, dedupeKey: key, to: r.email, toName: r.name, ...email })))).length;
  }
  return queued;
}
