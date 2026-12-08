import { describe, expect, it } from "vitest";
import {
  annualTax,
  computePayslip,
  monthsRemainingInFy,
  OffPayrollError,
  splitGross,
  type Extras,
  type SalaryInput,
} from "./engine";
import { defaultRules, defaultTaxYear } from "./rules";

const base: SalaryInput = {
  payrollStatus: "on_payroll",
  basic: 10000,
  hra: 4000,
  special: 4000,
  pfApplicable: true,
  esiMode: "auto",
  ptApplicable: true,
  tdsApplicable: true,
};
const ZERO = { grossPaid: 0, tdsDeducted: 0 };
const calc = (
  s: SalaryInput,
  p: { year: number; month: number; lopDays: number; extras?: Extras },
  ytd = ZERO,
  rules = defaultRules(p.month >= 4 ? p.year : p.year - 1),
) => computePayslip(s, p, ytd, rules);
const nov2026 = { year: 2026, month: 11, lopDays: 0 };

describe("off-payroll staff", () => {
  it("never get a payslip", () => {
    expect(() =>
      calc({ ...base, payrollStatus: "off_payroll" }, nov2026),
    ).toThrow(OffPayrollError);
  });
});

describe("field helper on fixed ₹18,000", () => {
  const p = calc(base, nov2026);
  it("pays PF at 12% of basic", () => expect(p.pfEmployee).toBe(1200));
  it("splits employer PF into EPS and EPF", () => {
    expect(p.pfEmployerEps).toBe(833);
    expect(p.pfEmployerEpf).toBe(367);
  });
  it("is covered by ESI, rounded up", () => {
    expect(p.esiEmployee).toBe(135); // 18000 × 0.75%
    expect(p.esiEmployer).toBe(585); // 18000 × 3.25%
  });
  it("pays no Karnataka PT below ₹25,000", () => expect(p.pt).toBe(0));
  it("pays no TDS", () => expect(p.tds).toBe(0));
  it("nets correctly", () => expect(p.net).toBe(18000 - 1200 - 135));
});

describe("office staff on ₹60,000", () => {
  const s = { ...base, ...splitGross(60000) };
  const p = calc(s, nov2026);
  it("caps PF wages at ₹15,000", () => {
    expect(p.pfWage).toBe(15000);
    expect(p.pfEmployee).toBe(1800);
    expect(p.pfEmployerEps).toBe(1250);
    expect(p.pfEmployerEpf).toBe(550);
  });
  it("is outside ESI", () => expect(p.esiEmployee).toBe(0));
  it("pays ₹200 PT, ₹300 in February", () => {
    expect(p.pt).toBe(200);
    expect(calc(s, { year: 2027, month: 2, lopDays: 0 }).pt).toBe(300);
  });
  it("pays no TDS at ₹7.2 lakh a year (rebate)", () => expect(p.tds).toBe(0));
});

describe("loss of pay", () => {
  it("prorates earnings by paid days", () => {
    const p = calc(base, { year: 2026, month: 11, lopDays: 3 });
    expect(p.paidDays).toBe(27);
    expect(p.basic).toBe(9000);
    expect(p.gross).toBe(16200);
  });
  it("rejects impossible LOP", () => {
    expect(() => calc(base, { year: 2026, month: 2, lopDays: 29 })).toThrow();
  });
});

describe("new regime tax", () => {
  const r = defaultTaxYear(2026);
  it("is nil up to ₹12 lakh taxable", () => expect(annualTax(1200000, r)).toBe(0));
  it("applies marginal relief just above ₹12 lakh", () => {
    expect(annualTax(1210000, r)).toBe(Math.round(10000 * 1.04));
  });
  it("computes ₹20 lakh taxable", () => {
    // 20k + 40k + 60k + 80k = 2,00,000 + 4% cess
    expect(annualTax(2000000, r)).toBe(208000);
  });
  it("spreads annual tax over the financial year", () => {
    const s = { ...base, ...splitGross(200000) }; // ₹24L a year
    const april = calc(s, { year: 2026, month: 4, lopDays: 0 });
    const tax = annualTax(2400000 - 75000, r);
    expect(april.projectedAnnualTax).toBe(tax);
    expect(april.tds).toBe(Math.round(tax / 12));
  });
  it("trues up using tax already deducted", () => {
    const s = { ...base, ...splitGross(200000) };
    const p = calc(s, { year: 2027, month: 3, lopDays: 0 }, {
      grossPaid: 200000 * 11,
      tdsDeducted: 0,
    });
    expect(p.tds).toBe(p.projectedAnnualTax);
  });
  it("refuses a month whose tax year has no slabs", () => {
    const rules = { ...defaultRules(2026), tax: null };
    expect(() => calc(base, { year: 2030, month: 5, lopDays: 0 }, ZERO, rules)).toThrow(/Settings/);
  });
});

describe("half days and EPS age limit", () => {
  it("prorates a half-day LOP", () => {
    const p = calc(base, { year: 2026, month: 11, lopDays: 1.5 });
    expect(p.paidDays).toBe(28.5);
    expect(p.basic).toBe(9500);
  });
  it("stops EPS at 58, moving the employer share to EPF", () => {
    const p = calc({ ...base, dateOfBirth: "1968-11-01" }, nov2026);
    expect(p.epsWage).toBe(0);
    expect(p.pfEmployerEps).toBe(0);
    expect(p.pfEmployerEpf).toBe(1200);
    const younger = calc({ ...base, dateOfBirth: "1968-11-02" }, nov2026);
    expect(younger.pfEmployerEps).toBe(833);
  });
  it("rounds ESI up without floating-point drift", () => {
    const p = calc({ ...base, basic: 10000, hra: 4000, special: 6000 }, nov2026);
    expect(p.esiEmployee).toBe(150); // 20000 × 0.75%
  });
});

describe("financial year months", () => {
  it("counts months left including the current one", () => {
    expect(monthsRemainingInFy(4)).toBe(12);
    expect(monthsRemainingInFy(12)).toBe(4);
    expect(monthsRemainingInFy(1)).toBe(3);
    expect(monthsRemainingInFy(3)).toBe(1);
  });
});

describe("one-off pay and deductions", () => {
  const plain = calc(base, nov2026);
  const p = calc(base, { ...nov2026, extras: { incentive: 2000, reimbursement: 500, recovery: 1000 } });
  it("adds an incentive to gross but not to PF wages", () => {
    expect(p.gross).toBe(plain.gross + 2000);
    expect(p.pfEmployee).toBe(plain.pfEmployee);
  });
  it("includes the incentive in ESI contribution", () => {
    expect(p.esiEmployee).toBe(Math.ceil(20000 * 0.0075));
  });
  it("pays reimbursement and takes recovery from take-home", () => {
    expect(p.net).toBe(p.gross + 500 - (p.pfEmployee + p.esiEmployee + p.pt + p.tds + 1000));
    expect(p.totalDeductions).toBe(p.pfEmployee + p.esiEmployee + p.pt + p.tds + 1000);
  });
  it("refuses a recovery larger than the pay", () => {
    expect(() => calc(base, { ...nov2026, extras: { recovery: 50000 } })).toThrow(/more than this month/);
  });
});
