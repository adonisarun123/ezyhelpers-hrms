import { describe, expect, it } from "vitest";
import type { DayInput } from "../attendance-calc";
import { buildReport, reportPeriod, reportsDue, type ReportPerson } from "./build";
import { renderReport } from "./render";

const person = (id: number, name: string, x: Partial<DayInput> = {}): ReportPerson => ({
  id, name, empCode: `E${id}`, leaveCode: (d) => (x.leaves?.has(d) ? "CL" : undefined),
  input: { marks: new Map(), leaves: new Map(), holidays: new Set(), weeklyOff: [0], dateOfJoining: null, dateOfExit: null, ...x },
});
const none = { joined: [], left: [], waiting: 0, comingUp: [] };

describe("reportPeriod", () => {
  it("covers the seven days ending today", () => expect(reportPeriod("weekly", "2027-01-02")).toEqual({ from: "2026-12-27", to: "2027-01-02" }));
  it("covers the month before, across a new year", () => expect(reportPeriod("monthly", "2027-01-01")).toEqual({ from: "2026-12-01", to: "2026-12-31" }));
});

describe("reportsDue", () => {
  const s = { reportHour: 19, weeklyDay: 6 };
  it("waits for the hour", () => expect(reportsDue("2026-12-28", 18, s, false)).toEqual([]));
  it("sends daily on a working day", () => expect(reportsDue("2026-12-28", 19, s, false)).toEqual(["daily"]));
  it("sends nothing on a day off", () => expect(reportsDue("2026-12-27", 20, s, true)).toEqual([]));
  it("sends weekly on its day, even on a holiday", () => expect(reportsDue("2026-12-26", 19, s, true)).toEqual(["weekly"]));
  it("sends monthly on the 1st and catches up for two more days", () => {
    expect(reportsDue("2027-01-01", 19, s, false)).toContain("monthly");
    expect(reportsDue("2027-01-03", 19, s, true)).toContain("monthly");
    expect(reportsDue("2027-01-04", 19, s, false)).not.toContain("monthly");
  });
});

describe("buildReport", () => {
  const d = "2026-12-28"; // Monday
  const people = [
    person(1, "Asha", { marks: new Map([[d, "present"]]) }),
    person(2, "Bala", { marks: new Map([[d, "absent"]]) }),
    person(3, "Chitra", { leaves: new Map([[d, { date: d, paid: true, halfDay: false }]]) }),
    person(4, "Dev"),
    person(5, "Esha", { dateOfJoining: "2026-12-29" }),
  ];
  it("names who was away and says who was never marked", () => {
    const r = buildReport({ kind: "daily", from: d, to: d, people, ...none, waiting: 2 });
    expect(r.days[0]).toMatchObject({ present: 2, absent: 1, leave: 1, off: false });
    expect(r.unmarked).toBe(1);
    expect(r.absent).toEqual(["Bala"]);
    expect(r.onLeave).toEqual(["Chitra (CL)"]);
    const e = renderReport(r, "https://x");
    expect(e.subject).toContain("1 absent, 1 on leave");
    expect(e.text).toContain("2 of 4 present");
    expect(e.text).toContain("1 person is not marked yet");
    expect(e.text).toContain("2 leave or permission requests are waiting");
  });
  it("does not count days before joining as loss of pay", () => {
    const r = buildReport({ kind: "weekly", from: "2026-12-27", to: "2027-01-02", people, ...none });
    expect(r.people.find((p) => p.name === "Esha")!.unpaid).toBe(0);
    expect(r.people.find((p) => p.name === "Bala")!.unpaid).toBe(1);
    expect(r.days[0].off).toBe(true); // Sunday
    expect(renderReport(r, "https://x").text).toContain("6 working days, 5 people. 1 day absent, 0 half days, 1 day of leave.");
  });
});
