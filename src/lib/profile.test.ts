import { describe, expect, it } from "vitest";
import { missingDetails } from "./profile";

const blank = {
  payrollStatus: "on_payroll" as const, status: "active" as const,
  phone: null, dateOfJoining: null, dateOfBirth: null, address: null, emergencyContactPhone: null, fatherOrSpouseName: null,
  basic: 9000, hra: 3600, special: 5400, pfApplicable: true, esiMode: "auto" as const,
  pan: null, uan: null, esiNumber: null, bankAccount: null, bankIfsc: null,
};

describe("missing details", () => {
  it("asks for bank, PF and ESI details for payroll staff under the ESI limit", () => {
    const labels = missingDetails(blank).map((m) => m.label);
    expect(labels).toEqual(expect.arrayContaining(["Bank account number", "PF number (UAN)", "ESI number", "PAN"]));
  });
  it("does not ask off-payroll staff for salary or statutory numbers", () => {
    const labels = missingDetails({ ...blank, payrollStatus: "off_payroll" }).map((m) => m.label);
    expect(labels).toEqual(["Mobile number", "Date of joining", "Address", "Emergency contact"]);
  });
  it("skips ESI above the limit and PF when PF is off", () => {
    const labels = missingDetails({ ...blank, basic: 30000, pfApplicable: false }).map((m) => m.label);
    expect(labels).not.toContain("ESI number");
    expect(labels).not.toContain("PF number (UAN)");
  });
});
