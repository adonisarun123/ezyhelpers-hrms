import { describe, expect, it } from "vitest";
import { payWindow, payrollSummary, type DayInput } from "./attendance-calc";

const base = (over: Partial<DayInput> = {}): DayInput => ({
  marks: new Map(), leaves: new Map(), holidays: new Set(), weeklyOff: [0],
  dateOfJoining: null, dateOfExit: null, ...over,
});
const dec = { first: "2026-12-01", last: "2026-12-31" };

describe("payWindow", () => {
  it("is the calendar month with no cut-off", () => {
    expect(payWindow(2026, 2, 0)).toEqual({ first: "2026-02-01", last: "2026-02-28" });
  });
  it("runs 26th to 25th with a cut-off of 25", () => {
    expect(payWindow(2026, 12, 25)).toEqual({ first: "2026-11-26", last: "2026-12-25" });
    expect(payWindow(2027, 1, 25)).toEqual({ first: "2026-12-26", last: "2027-01-25" });
    expect(payWindow(2027, 3, 25)).toEqual({ first: "2027-02-26", last: "2027-03-25" });
  });
});

describe("payrollSummary with a 26th to 25th window", () => {
  const win = payWindow(2026, 12, 25);
  it("takes absences from the window, not the calendar month", () => {
    const marks = new Map<string, "present" | "absent" | "half_day">([
      ["2026-11-27", "absent"], ["2026-12-10", "half_day"], ["2026-12-28", "absent"],
    ]);
    const s = payrollSummary(win, dec, base({ marks }));
    expect(s.absent).toBe(1);
    expect(s.halfDays).toBe(1);
    expect(s.lop).toBe(1.5);
  });
  it("pays a joiner only from their joining date in the month", () => {
    const s = payrollSummary(win, dec, base({ dateOfJoining: "2026-12-10" }));
    expect(s.notEmployed).toBe(9);
    expect(s.lop).toBe(9);
  });
  it("cuts a leaver's pay at their last day in the month", () => {
    const s = payrollSummary(win, dec, base({ dateOfExit: "2026-12-20", marks: new Map([["2026-12-05", "absent"]]) }));
    expect(s.notEmployed).toBe(11);
    expect(s.lop).toBe(12);
  });
  it("matches the plain month when there is no cut-off", () => {
    const s = payrollSummary(dec, dec, base({ marks: new Map([["2026-12-05", "absent"]]) }));
    expect(s.lop).toBe(1);
  });
});
