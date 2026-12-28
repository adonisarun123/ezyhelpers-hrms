import { describe, expect, it } from "vitest";
import { approverLeaveEmail, employeeLeaveEmail, type LeaveMail } from "./leave-email";

const leave: LeaveMail = {
  event: "approved", employeeName: "Asha Rao", by: "HR", note: "Enjoy",
  what: { kind: "leave", typeName: "Casual Leave", from: "2026-12-29", to: "2026-12-30", days: 2, halfDay: false, halfDayPart: null, paid: true },
};

describe("employeeLeaveEmail", () => {
  it("says what was decided, for which dates and by whom", () => {
    const e = employeeLeaveEmail(leave, "https://x");
    expect(e.subject).toContain("Your leave is approved");
    for (const s of ["Hi Asha", "Casual Leave", "2 working days", "Approved by: HR", "Remark: Enjoy", "https://x/me/leave"]) expect(e.text).toContain(s);
  });
  it("marks unpaid and half-day leave", () => {
    const e = employeeLeaveEmail({ ...leave, event: "recorded", what: { ...leave.what, kind: "leave", to: "2026-12-29", days: 0.5, halfDay: true, halfDayPart: "second", paid: false } as LeaveMail["what"] }, "https://x");
    expect(e.text).toContain("Half day, afternoon");
    expect(e.text).toContain("(unpaid)");
    expect(e.subject).toContain("You are marked on leave");
  });
  it("escapes what people type", () => {
    const e = employeeLeaveEmail({ ...leave, note: "<script>x</script>" }, "https://x");
    expect(e.html).not.toContain("<script>");
  });
});

it("approver email links to the page they can decide on", () => {
  const e = approverLeaveEmail({ ...leave, event: "requested", what: { kind: "permission", date: "2026-12-29", start: "10:00", end: "11:30", minutes: 90 } }, "https://x", "/team");
  expect(e.subject).toContain("Asha Rao has asked for a permission");
  expect(e.text).toContain("10:00 am to 11:30 am (1 hr 30 min)");
  expect(e.text).toContain("https://x/team");
});
