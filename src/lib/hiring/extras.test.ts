import { describe, expect, it } from "vitest";
import { cleanScores, parseScorecard, summarize } from "./feedback";
import { buildIcs, fold, googleCalendarLink, icsText } from "./ics";
import { bucket } from "./tasks";
import { candidateReminder, whatsappLink } from "./reminders";

describe("scorecard", () => {
  it("cleans and de-duplicates criteria", () => {
    expect(parseScorecard(" Communication, cooking ,,Cooking\nHindi ")).toEqual(["Communication", "cooking", "Hindi"]);
  });
  it("keeps only 1-5 scores for known criteria", () => {
    expect(cleanScores(["A", "B", "C"], { A: "4", B: "9", C: "", D: "3" })).toEqual({ A: 4 });
  });
});

describe("summarize feedback", () => {
  it("averages ratings and per-item scores and counts votes", () => {
    const s = summarize([
      { rating: 4, recommendation: "yes", scores: { Communication: 4, Cooking: 5 } },
      { rating: 5, recommendation: "strong_yes", scores: { Communication: 3 } },
      { rating: null, recommendation: null, scores: {} },
    ]);
    expect(s.count).toBe(3);
    expect(s.avgRating).toBe(4.5);
    expect(s.votes).toEqual({ strong_yes: 1, yes: 1, no: 0, strong_no: 0 });
    expect(s.verdict).toBe("hire");
    expect(s.criteria).toEqual([{ name: "Communication", avg: 3.5, count: 2 }, { name: "Cooking", avg: 5, count: 1 }]);
  });
  it("reports mixed and empty panels", () => {
    expect(summarize([{ rating: 2, recommendation: "no", scores: null }, { rating: 4, recommendation: "yes", scores: null }]).verdict).toBe("mixed");
    expect(summarize([]).verdict).toBeNull();
    expect(summarize([]).avgRating).toBeNull();
  });
});

describe("calendar invite", () => {
  const ev = { uid: "interview-7@ezyhelpers", start: new Date("2026-12-15T05:30:00Z"), durationMin: 45, title: "Interview: Asha, Cook", location: "HSR Layout; Bengaluru" };
  it("builds a valid VEVENT in UTC with escaped text and CRLF lines", () => {
    const ics = buildIcs(ev, new Date("2026-12-14T00:00:00Z"));
    expect(ics).toContain("DTSTART:20261215T053000Z\r\n");
    expect(ics).toContain("DTEND:20261215T061500Z\r\n");
    expect(ics).toContain("SUMMARY:Interview: Asha\\, Cook\r\n");
    expect(ics).toContain("LOCATION:HSR Layout\; Bengaluru\r\n");
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });
  it("marks cancelled invites", () => {
    const ics = buildIcs({ ...ev, cancelled: true, sequence: 2 });
    expect(ics).toContain("METHOD:CANCEL");
    expect(ics).toContain("STATUS:CANCELLED");
    expect(ics).toContain("SEQUENCE:2");
  });
  it("folds long lines at 75 octets", () => {
    const folded = fold("DESCRIPTION:" + "x".repeat(200));
    for (const l of folded.split("\r\n")) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, "")).toBe("DESCRIPTION:" + "x".repeat(200));
  });
  it("escapes newlines and backslashes", () => {
    expect(icsText("a\\b\nc")).toBe("a\\\\b\\nc");
  });
  it("makes a Google Calendar link", () => {
    const u = new URL(googleCalendarLink(ev));
    expect(u.searchParams.get("action")).toBe("TEMPLATE");
    expect(u.searchParams.get("dates")).toBe("20261215T053000Z/20261215T061500Z");
  });
});

describe("tasks and reminders", () => {
  it("buckets tasks by due date", () => {
    expect(bucket({ dueDate: "2026-12-13", doneAt: null }, "2026-12-14")).toBe("overdue");
    expect(bucket({ dueDate: "2026-12-14", doneAt: null }, "2026-12-14")).toBe("today");
    expect(bucket({ dueDate: "2026-12-20", doneAt: null }, "2026-12-14")).toBe("upcoming");
    expect(bucket({ dueDate: null, doneAt: null }, "2026-12-14")).toBe("someday");
    expect(bucket({ dueDate: "2026-12-01", doneAt: new Date() }, "2026-12-14")).toBe("done");
  });
  it("writes a reminder and a WhatsApp link", () => {
    const t = candidateReminder({ name: "Asha", company: "EzyHelpers", job: "Cook", date: "15 Dec 2026", time: "11:00 am", where: "In person" });
    expect(t).toContain("Cook role on 15 Dec 2026 at 11:00 am (In person)");
    expect(whatsappLink("9876543210", "hi there")).toBe("https://wa.me/919876543210?text=hi%20there");
  });
});
