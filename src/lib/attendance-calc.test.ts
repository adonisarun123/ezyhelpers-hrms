import { describe, expect, it } from "vitest";
import { classifyDay, leaveDays, summarize, type DayInput } from "./attendance-calc";

const base = (): DayInput => ({
  marks: new Map(),
  leaves: new Map(),
  holidays: new Set(["2026-11-01"]),
  weeklyOff: [0],
  dateOfJoining: "2025-01-01",
  dateOfExit: null,
});

describe("attendance", () => {
  it("treats unmarked working days as present and Sundays as weekly off", () => {
    const s = summarize("2026-11-01", "2026-11-30", base());
    expect(s.weeklyOffs).toBe(4); // Nov 8, 15, 22, 29; Nov 1 (Sunday) counts as the holiday
    expect(s.holidays).toBe(1);
    expect(s.lop).toBe(0);
  });
  it("counts absences, half days and unpaid leave as LOP; paid leave is not", () => {
    const x = base();
    x.marks.set("2026-11-03", "absent");
    x.marks.set("2026-11-04", "half_day");
    x.leaves.set("2026-11-05", { date: "2026-11-05", paid: false, halfDay: false });
    x.leaves.set("2026-11-06", { date: "2026-11-06", paid: true, halfDay: false });
    x.leaves.set("2026-11-07", { date: "2026-11-07", paid: false, halfDay: true });
    expect(summarize("2026-11-01", "2026-11-30", x).lop).toBe(3);
  });
  it("approved leave wins over an absent mark", () => {
    const x = base();
    x.marks.set("2026-11-03", "absent");
    x.leaves.set("2026-11-03", { date: "2026-11-03", paid: true, halfDay: false });
    expect(classifyDay("2026-11-03", x)).toBe("paid_leave");
  });
  it("counts days before joining as LOP", () => {
    const x = { ...base(), dateOfJoining: "2026-11-21" };
    expect(summarize("2026-11-01", "2026-11-30", x).lop).toBe(20);
  });
  it("leave days skip weekly offs and holidays", () => {
    expect(leaveDays("2026-11-06", "2026-11-10", false, [0], new Set(["2026-11-09"]))).toBe(3);
    expect(leaveDays("2026-11-06", "2026-11-06", true, [0], new Set())).toBe(0.5);
  });
});
