import { describe, expect, it } from "vitest";
import { addressOf, afterError, backoffMinutes, cannotSend, isEmail, MAX_ATTEMPTS } from "./rules";

const smtp = { SMTP_HOST: "h", SMTP_USER: "u", SMTP_PASS: "p" };

describe("cannotSend", () => {
  it("never sends from a preview, even with a mailbox", () => expect(cannotSend({ ...smtp, VERCEL_ENV: "preview" })).toMatch(/preview/));
  it("needs a mailbox", () => expect(cannotSend({ VERCEL_ENV: "production" })).toMatch(/mailbox/));
  it("sends from production", () => expect(cannotSend({ ...smtp, VERCEL_ENV: "production" })).toBeNull());
});

describe("addressOf", () => {
  it("prefers the work email", () => expect(addressOf({ email: " A@x.com ", personalEmail: "b@y.com" })).toBe("a@x.com"));
  it("falls back to personal when work is blank or broken", () => {
    expect(addressOf({ email: "", personalEmail: "b@y.com" })).toBe("b@y.com");
    expect(addressOf({ email: "not an email", personalEmail: "b@y.com" })).toBe("b@y.com");
  });
  it("is null with neither", () => expect(addressOf({ email: null, personalEmail: null })).toBeNull());
  it("refuses two addresses in one field", () => expect(isEmail("a@x.com,b@x.com")).toBe(false));
});

describe("afterError", () => {
  it("gives up at once on a refused address", () => expect(afterError({ responseCode: 550 }, 1).final).toBe(true));
  it("retries a refused sign-in, which is about our password and not the address", () => expect(afterError({ code: "EAUTH", responseCode: 535 }, 1).final).toBe(false));
  it("retries network trouble up to the limit", () => {
    expect(afterError({ code: "ETIMEDOUT" }, 1).final).toBe(false);
    expect(afterError({ code: "ETIMEDOUT" }, MAX_ATTEMPTS).final).toBe(true);
  });
  it("waits longer each time", () => expect([1, 2, 3].map(backoffMinutes)).toEqual([5, 20, 80]));
});
