import { describe, expect, it } from "vitest";
import { nextOccurrence, upcomingCelebrations } from "./celebrations";

describe("celebrations", () => {
  it("finds this year's or next year's date", () => {
    expect(nextOccurrence("1990-12-20", "2026-12-18")).toEqual({ date: "2026-12-20", year: 2026 });
    expect(nextOccurrence("1990-01-02", "2026-12-18")).toEqual({ date: "2027-01-02", year: 2027 });
  });
  it("moves 29 February to the 28th in other years", () => {
    expect(nextOccurrence("1996-02-29", "2027-01-10")).toEqual({ date: "2027-02-28", year: 2027 });
    expect(nextOccurrence("1996-02-29", "2028-01-10")).toEqual({ date: "2028-02-29", year: 2028 });
  });
  it("lists birthdays and anniversaries within the window, soonest first", () => {
    const list = upcomingCelebrations([
      { id: 1, name: "Asha", dateOfBirth: "1995-12-18", dateOfJoining: "2024-12-25" },
      { id: 2, name: "Ravi", dateOfBirth: "1990-01-30", dateOfJoining: "2026-12-20" },
    ], "2026-12-18", 14);
    expect(list.map((c) => [c.name, c.kind, c.inDays, c.years])).toEqual([
      ["Asha", "birthday", 0, 31],
      ["Asha", "anniversary", 7, 2],
    ]);
  });
});
