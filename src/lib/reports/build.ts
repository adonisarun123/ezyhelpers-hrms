import { classifyDay, summarize, type DayInput, type MonthSummary } from "../attendance-calc";
import { daysBetween, iso, monthBounds, parseIso, weekday } from "../dates";

/** Attendance report figures and schedule. Pure, so they can be tested. */

export const REPORT_KINDS = ["daily", "weekly", "monthly"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];
export const isReportKind = (v: unknown): v is ReportKind => (REPORT_KINDS as readonly unknown[]).includes(v);

export const addDays = (d: string, n: number) => iso(new Date(parseIso(d).getTime() + n * 86400000));

/** The dates a report covers when it goes out on `today`. */
export function reportPeriod(kind: ReportKind, today: string): { from: string; to: string } {
  if (kind === "daily") return { from: today, to: today };
  if (kind === "weekly") return { from: addDays(today, -6), to: today };
  const [y, m] = today.split("-").map(Number);
  const b = m === 1 ? monthBounds(y - 1, 12) : monthBounds(y, m - 1);
  return { from: b.first, to: b.last };
}

/** Days after the 1st on which a missed monthly report is still sent. */
const MONTHLY_GRACE = 3;

/**
 * Reports to send at this moment: daily on working days, weekly on the chosen
 * day, monthly on the 1st for the month before. Safe to ask every hour, since
 * each report goes to each person once.
 */
export function reportsDue(today: string, hour: number, s: { reportHour: number; weeklyDay: number }, dayOff: boolean): ReportKind[] {
  if (hour < s.reportHour) return [];
  const out: ReportKind[] = [];
  if (!dayOff) out.push("daily");
  if (weekday(today) === s.weeklyDay) out.push("weekly");
  if (Number(today.slice(8)) <= MONTHLY_GRACE) out.push("monthly");
  return out;
}

export const reportKey = (kind: ReportKind, to: string, email: string) => `report:${kind}:${to}:${email}`;

export type ReportPerson = { id: number; name: string; empCode: string; input: DayInput; leaveCode: (date: string) => string | undefined; permission?: string };
export type ComingUp = { date: string; what: string };

export type PersonTotals = { name: string; empCode: string; summary: MonthSummary; unpaid: number };
export type DayTotals = { date: string; off: boolean; present: number; absent: number; halfDay: number; leave: number };

export type Report = {
  kind: ReportKind;
  from: string;
  to: string;
  people: PersonTotals[];
  days: DayTotals[];
  /** Working days nobody marked, which count as present. */
  unmarked: number;
  absent: string[];
  halfDay: string[];
  onLeave: string[];
  permissions: string[];
  joined: string[];
  left: string[];
  waiting: number;
  comingUp: ComingUp[];
  payPeriodNote: string | null;
};

export function buildReport(o: {
  kind: ReportKind; from: string; to: string; people: ReportPerson[];
  joined: string[]; left: string[]; waiting: number; comingUp: ComingUp[]; payPeriodNote?: string | null;
}): Report {
  const dates = daysBetween(o.from, o.to);
  let unmarked = 0;
  const days = dates.map((date): DayTotals => {
    const t = { date, off: false, present: 0, absent: 0, halfDay: 0, leave: 0 };
    let working = 0;
    for (const p of o.people) {
      const k = classifyDay(date, p.input);
      if (k === "not_employed" || k === "holiday" || k === "weekly_off") continue;
      working++;
      if (k === "present") {
        t.present++;
        if (!p.input.marks.has(date)) unmarked++;
      } else if (k === "absent") t.absent++;
      else if (k === "half_day") t.halfDay++;
      else t.leave++;
    }
    t.off = working === 0;
    return t;
  });
  const names = (want: (k: ReturnType<typeof classifyDay>) => boolean, note?: (p: ReportPerson) => string | undefined) =>
    o.people.filter((p) => want(classifyDay(o.to, p.input))).map((p) => {
      const n = note?.(p);
      return n ? `${p.name} (${n})` : p.name;
    });
  return {
    kind: o.kind, from: o.from, to: o.to, days, unmarked,
    people: o.people.map((p) => {
      const summary = summarize(o.from, o.to, p.input);
      return { name: p.name, empCode: p.empCode, summary, unpaid: summary.lop - summary.notEmployed };
    }),
    absent: names((k) => k === "absent"),
    halfDay: names((k) => k === "half_day"),
    onLeave: names((k) => k.endsWith("_leave"), (p) => {
      const half = p.input.leaves.get(o.to)?.halfDay;
      return [p.leaveCode(o.to), half ? "half day" : ""].filter(Boolean).join(", ");
    }),
    permissions: o.people.filter((p) => p.permission).map((p) => `${p.name} (${p.permission})`),
    joined: o.joined, left: o.left, waiting: o.waiting,
    comingUp: [...o.comingUp].sort((a, b) => a.date.localeCompare(b.date) || a.what.localeCompare(b.what)),
    payPeriodNote: o.payPeriodNote ?? null,
  };
}
