import { daysBetween, weekday } from "./dates";

export type DayKind =
  | "present"
  | "absent"
  | "half_day"
  | "paid_leave"
  | "unpaid_leave"
  | "half_paid_leave"
  | "half_unpaid_leave"
  | "holiday"
  | "weekly_off"
  | "not_employed";

export type LeaveDay = { date: string; paid: boolean; halfDay: boolean };

export type DayInput = {
  marks: Map<string, "present" | "absent" | "half_day">;
  leaves: Map<string, LeaveDay>;
  holidays: Set<string>;
  weeklyOff: number[];
  dateOfJoining: string | null;
  dateOfExit: string | null;
};

/**
 * How one day counts. Order: outside employment, approved leave, a marked
 * attendance status, holiday or weekly off, otherwise present (unmarked days
 * are treated as worked).
 */
export function classifyDay(date: string, x: DayInput): DayKind {
  if ((x.dateOfJoining && date < x.dateOfJoining) || (x.dateOfExit && date > x.dateOfExit)) return "not_employed";
  const leave = x.leaves.get(date);
  if (leave) {
    if (leave.halfDay) return leave.paid ? "half_paid_leave" : "half_unpaid_leave";
    return leave.paid ? "paid_leave" : "unpaid_leave";
  }
  const mark = x.marks.get(date);
  if (mark) return mark;
  if (x.holidays.has(date)) return "holiday";
  if (x.weeklyOff.includes(weekday(date))) return "weekly_off";
  return "present";
}

/** Loss-of-pay weight of a day. */
export function lopWeight(k: DayKind) {
  switch (k) {
    case "absent":
    case "unpaid_leave":
    case "not_employed":
      return 1;
    case "half_day":
    case "half_unpaid_leave":
      return 0.5;
    default:
      return 0;
  }
}

export type MonthSummary = {
  present: number;
  absent: number;
  halfDays: number;
  paidLeave: number;
  unpaidLeave: number;
  holidays: number;
  weeklyOffs: number;
  notEmployed: number;
  lop: number;
};

export function summarize(first: string, last: string, x: DayInput): MonthSummary {
  const s: MonthSummary = { present: 0, absent: 0, halfDays: 0, paidLeave: 0, unpaidLeave: 0, holidays: 0, weeklyOffs: 0, notEmployed: 0, lop: 0 };
  for (const d of daysBetween(first, last)) {
    const k = classifyDay(d, x);
    s.lop += lopWeight(k);
    if (k === "present") s.present++;
    else if (k === "absent") s.absent++;
    else if (k === "half_day") s.halfDays++;
    else if (k === "paid_leave") s.paidLeave++;
    else if (k === "unpaid_leave") s.unpaidLeave++;
    else if (k === "half_paid_leave") { s.paidLeave += 0.5; s.present += 0.5; }
    else if (k === "half_unpaid_leave") { s.unpaidLeave += 0.5; s.present += 0.5; }
    else if (k === "holiday") s.holidays++;
    else if (k === "weekly_off") s.weeklyOffs++;
    else s.notEmployed++;
  }
  return s;
}

/** Working days in a leave request: weekly offs and holidays are not counted. */
export function leaveDays(from: string, to: string, halfDay: boolean, weeklyOff: number[], holidays: Set<string>) {
  if (halfDay) return from === to ? 0.5 : NaN;
  return daysBetween(from, to).filter((d) => !weeklyOff.includes(weekday(d)) && !holidays.has(d)).length;
}
