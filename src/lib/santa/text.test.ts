import { describe, expect, it } from "vitest";
import { cleanLink, fromIstInput, groupMessage, ideasFromForm, inviteMessage, istDateTime, rupeeRange, toIstInput, unmetSummary } from "./text";

describe("santa text helpers", () => {
  it("reads and writes India time for date inputs", () => {
    const d = fromIstInput("2026-12-23T16:00")!;
    expect(d.toISOString()).toBe("2026-12-23T10:30:00.000Z");
    expect(toIstInput(d)).toBe("2026-12-23T16:00");
    expect(istDateTime(d)).toMatch(/23 Dec.*4:00/);
    expect(fromIstInput("nope")).toBeNull();
  });

  it("keeps only https shop links", () => {
    expect(cleanLink("amazon.in/dp/123")).toBe("https://amazon.in/dp/123");
    expect(cleanLink("javascript:alert(1)")).toBeUndefined();
    expect(cleanLink("http://flipkart.com/x")).toBeUndefined();
    expect(cleanLink("https://www.myntra.com/a?b=c")).toBe("https://www.myntra.com/a?b=c");
  });

  it("reads gift ideas and skips empty rows", () => {
    const fd = new FormData();
    fd.set("idea_title_0", "Mug");
    fd.set("idea_link_1", "https://www.amazon.in/x");
    fd.set("idea_note_2", "note only, no title");
    expect(ideasFromForm(fd)).toEqual([{ title: "Mug" }, { title: "amazon.in", link: "https://www.amazon.in/x" }]);
  });

  it("formats budgets and messages", () => {
    expect(rupeeRange(500, 1000)).toBe("₹500–₹1,000");
    expect(rupeeRange(null, 1000)).toBe("Up to ₹1,000");
    const msg = inviteMessage({ name: "Asha Rao", event: "Xmas 2026", budget: "₹500", link: "https://x/santa/abc", company: "EzyHelpers" });
    expect(msg).toContain("Hi Asha,");
    expect(msg).toContain("https://x/santa/abc");
  });

  it("summarises rules the draw couldn't meet", () => {
    expect(unmetSummary({ department: 0, manager: 0, mutual: 0, repeat: 0 })).toBe("All rules met.");
    expect(unmetSummary({ department: 1, manager: 0, mutual: 2, repeat: 0 })).toContain("1 person gives within their own department; 2 pairs give to each other");
  });
});

describe("simple mode text", () => {
  it("shows only the day when the time is midnight in India", () => {
    expect(istDateTime(new Date("2026-12-22T18:30:00Z"))).toMatch(/23 Dec/);
    expect(istDateTime(new Date("2026-12-22T18:30:00Z"))).not.toMatch(/am|pm/i);
    expect(istDateTime(new Date("2026-12-23T10:30:00Z"))).toMatch(/4:00\s?pm/i);
  });
  it("group message for simple mode talks about unwrapping", () => {
    const t = groupMessage({ event: "Santa", budget: "₹200–₹500", link: "https://x/santa/e/a.b", company: "EzyHelpers", simple: true });
    expect(t).toMatch(/Unwrap/);
    expect(t).not.toMatch(/gift ideas/);
  });
});
