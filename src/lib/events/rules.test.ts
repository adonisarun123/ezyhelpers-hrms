import { describe, expect, it } from "vitest";
import { announceMessage, checkPicked, isPast, linkParts, readChoices, replyState, whenText } from "./rules";

const at = (s: string) => new Date(`${s}+05:30`);

describe("replyState", () => {
  const e = { status: "open", startsAt: at("2027-01-02T16:00"), repliesCloseAt: null };
  it("takes replies until the event starts when HR sets no date", () => {
    expect(replyState(e, at("2027-01-02T15:59").getTime())).toBe("open");
    expect(replyState(e, at("2027-01-02T16:00").getTime())).toBe("closed");
  });
  it("uses HR's own closing date first", () => {
    expect(replyState({ ...e, repliesCloseAt: at("2027-01-01T18:00") }, at("2027-01-01T18:01").getTime())).toBe("closed");
  });
  it("stays open with no dates, until HR closes or cancels", () => {
    const none = { status: "open", startsAt: null, repliesCloseAt: null };
    expect(replyState(none)).toBe("open");
    expect(replyState({ ...none, status: "closed" })).toBe("closed");
    expect(replyState({ ...none, status: "cancelled" })).toBe("cancelled");
  });
});

describe("isPast", () => {
  it("keeps an event with no end time current for its whole day in India", () => {
    const e = { startsAt: at("2027-01-02T16:00"), endsAt: null };
    expect(isPast(e, at("2027-01-02T23:59").getTime())).toBe(false);
    expect(isPast(e, at("2027-01-03T00:01").getTime())).toBe(true);
  });
});

describe("whenText", () => {
  it("shows India time and doesn't repeat the day", () => {
    const s = whenText({ startsAt: at("2027-01-02T16:00"), endsAt: at("2027-01-02T18:30") });
    expect(s).toMatch(/2 Jan 2027, 4:00.pm to 6:30.pm$/i);
  });
});

describe("readChoices", () => {
  const old = [{ id: "c1", label: "Yes" }, { id: "c2", label: "No" }];
  it("keeps ids when HR rewords or reorders, and never reuses a removed id", () => {
    const r = readChoices(["c2", "c1", ""], ["Nope", "Yes!", "Maybe"], old);
    expect(r).toEqual({ ok: true, choices: [{ id: "c2", label: "Nope" }, { id: "c1", label: "Yes!" }, { id: "c3", label: "Maybe" }] });
  });
  it("ignores made-up ids and blank rows, and refuses duplicates or none", () => {
    expect(readChoices(["zz", ""], ["Yes", "  "], [])).toEqual({ ok: true, choices: [{ id: "c1", label: "Yes" }] });
    expect(readChoices(["", ""], ["Yes", "yes "], []).ok).toBe(false);
    expect(readChoices([""], [" "], []).ok).toBe(false);
  });
});

describe("checkPicked", () => {
  const e = { choices: [{ id: "c1", label: "Yes" }, { id: "c2", label: "No" }], allowMultiple: false };
  it("allows one known answer, or several only when HR said so", () => {
    expect(checkPicked(e, ["c1"])).toEqual({ ok: true, ids: ["c1"] });
    expect(checkPicked(e, ["c1", "c2"]).ok).toBe(false);
    expect(checkPicked({ ...e, allowMultiple: true }, ["c2", "c1"])).toEqual({ ok: true, ids: ["c1", "c2"] });
    expect(checkPicked(e, ["c9"]).ok).toBe(false);
    expect(checkPicked(e, []).ok).toBe(false);
    expect(checkPicked(e, "c1").ok).toBe(false);
  });
});

describe("messages and links", () => {
  it("puts the title, place and link in the announcement", () => {
    const m = announceMessage({ title: "New Year lunch", details: "Bring a friend", startsAt: null, endsAt: null, place: "Pantry", repliesCloseAt: null, link: "https://x.in/e/1", company: "EzyHelpers" });
    expect(m).toContain("*New Year lunch*");
    expect(m).toContain("📍 Pantry");
    expect(m).toContain("\nhttps://x.in/e/1\n");
  });
  it("finds web links without their trailing full stop, and nothing else", () => {
    expect(linkParts("Map: https://maps.app/x. javascript:alert(1)")).toEqual([
      { text: "Map: " }, { text: "https://maps.app/x", href: "https://maps.app/x" }, { text: "." }, { text: " javascript:alert(1)" },
    ]);
  });
});
