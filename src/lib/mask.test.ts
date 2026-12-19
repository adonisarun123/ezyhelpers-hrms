import { describe, expect, it } from "vitest";
import { dmy, maskPan, maskTail } from "./mask";

describe("maskTail", () => {
  it("keeps the last four", () => expect(maskTail("123456789012")).toBe("•••• 9012"));
  it("ignores spaces", () => expect(maskTail("1234 5678 9012")).toBe("•••• 9012"));
  it("hides short values fully", () => expect(maskTail("123")).toBe("•••"));
  it("null for empty", () => {
    expect(maskTail("")).toBeNull();
    expect(maskTail(null)).toBeNull();
  });
});

describe("maskPan", () => {
  it("shows first two and last", () => expect(maskPan("abcde1234f")).toBe("AB•••••••F"));
  it("null for empty", () => expect(maskPan(null)).toBeNull());
});

describe("dmy", () => {
  it("flips ISO dates", () => expect(dmy("2026-12-19")).toBe("19-12-2026"));
  it("keeps null", () => expect(dmy(null)).toBeNull());
});
