import { describe, expect, it } from "vitest";
import { checkPermission, durationLabel, timeLabel, toMinutes } from "./permission-calc";

const rules = { perMonth: 2, maxMinutes: 120 };

describe("permission rules", () => {
  it("reads 24-hour times", () => {
    expect(toMinutes("09:30")).toBe(570);
    expect(toMinutes("24:00")).toBeNull();
    expect(toMinutes("9:30")).toBeNull();
    expect(toMinutes(null)).toBeNull();
  });
  it("labels times and durations", () => {
    expect(timeLabel("00:15")).toBe("12:15 am");
    expect(timeLabel("12:00")).toBe("12:00 pm");
    expect(timeLabel("16:45")).toBe("4:45 pm");
    expect(durationLabel(45)).toBe("45 min");
    expect(durationLabel(120)).toBe("2 hr");
    expect(durationLabel(90)).toBe("1 hr 30 min");
  });
  it("accepts a request inside the limits", () => {
    expect(checkPermission("10:00", "12:00", rules, 1)).toEqual({ ok: true, minutes: 120 });
  });
  it("rejects bad or reversed times", () => {
    expect(checkPermission("", "12:00", rules, 0).ok).toBe(false);
    expect(checkPermission("12:00", "11:00", rules, 0).ok).toBe(false);
    expect(checkPermission("12:00", "12:00", rules, 0).ok).toBe(false);
  });
  it("rejects a request longer than allowed", () => {
    const r = checkPermission("10:00", "12:01", rules, 0);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("half-day leave");
  });
  it("rejects once the monthly count is used up", () => {
    expect(checkPermission("10:00", "11:00", rules, 2).ok).toBe(false);
  });
  it("treats 0 as no limit", () => {
    expect(checkPermission("09:00", "17:00", { perMonth: 0, maxMinutes: 0 }, 50)).toEqual({ ok: true, minutes: 480 });
  });
});
