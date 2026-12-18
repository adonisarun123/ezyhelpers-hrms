import { describe, expect, it } from "vitest";
import {
  annualTax,
  hraExemption,
  taxWorking,
  computePayslip,
  monthsRemainingInFy,
  OffPayrollError,
  splitGross,
  type Extras,
  type SalaryInput,
} from "./engine";
import { defaultRules, defaultTaxYear, pfCeilingFor } from "./rules";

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

describe("old regime", () => {
  const tax = defaultTaxYear(2026);
  const decl = { regime: "old" as const, rentMonthly: 25000, metroCity: false, sec80c: 150000, sec80d: 25000, homeLoanInterest: 0, nps80ccd1b: 0 };
  const year = { gross: 1200000, basic: 600000, hra: 240000, professionalTax: 2500, rentMonths: 12 };
  it("works out HRA exemption as the least of the three limits", () => {
    expect(hraExemption(600000, 240000, 300000, false, tax.oldRegime!)).toBe(240000);
    expect(hraExemption(600000, 240000, 120000, false, tax.oldRegime!)).toBe(60000);
    expect(hraExemption(600000, 240000, 0, true, tax.oldRegime!)).toBe(0);
  });
  it("computes tax with deductions", () => {
    const w = taxWorking(year, decl, tax);
    expect(w.incomeFromSalary).toBe(907500);
    expect(w.taxableIncome).toBe(732500);
    expect(w.tax).toBe(61360);
  });
  it("applies the rebate up to the limit without marginal relief above it", () => {
    const at = (taxable: number) => taxWorking({ ...year, gross: taxable + 50000, hra: 0, professionalTax: 0 },
      { ...decl, rentMonthly: 0, sec80c: 0, sec80d: 0 }, tax).tax;
    expect(at(490000)).toBe(0);
    expect(at(510000)).toBe(15080);
  });
  it("caps deductions", () => {
    const w = taxWorking(year, { ...decl, sec80c: 500000, homeLoanInterest: 900000 }, tax);
    expect(w.sec80c).toBe(150000);
    expect(w.homeLoanInterest).toBe(200000);
  });
  it("uses the declaration in monthly TDS", () => {
    const s = { ...base, basic: 50000, hra: 20000, special: 30000 };
    const newR = calc(s, { year: 2026, month: 4, lopDays: 0 });
    const oldR = calc({ ...s, declaration: decl }, { year: 2026, month: 4, lopDays: 0 });
    expect(oldR.taxRegime).toBe("old");
    expect(oldR.projectedAnnualTax).toBe(61360);
    expect(newR.taxRegime).toBe("new");
    expect(oldR.tds).toBe(Math.round(61360 / 12));
  });
  it("refuses the old regime when its rules are missing", () => {
    const rules = { ...defaultRules(2026), tax: { ...tax, oldRegime: null } };
    expect(() => computePayslip({ ...base, declaration: decl }, { year: 2026, month: 4, lopDays: 0 }, ZERO, rules)).toThrow(/Old-regime/);
  });
});

describe("salary break-up with medical and conveyance", () => {
  it("splits gross into five parts that add up", () => {
    const s = splitGross(40000);
    expect(s).toEqual({ basic: 20000, hra: 8000, medical: 1250, conveyance: 1600, special: 9150 });
    expect(s.basic + s.hra + s.medical + s.conveyance + s.special).toBe(40000);
  });
  it("shrinks the fixed allowances for small salaries", () => {
    const s = splitGross(4000);
    expect(s).toEqual({ basic: 2000, hra: 800, medical: 0, conveyance: 1200, special: 0 });
  });
  it("adds medical and conveyance to gross but not to PF wages", () => {
    const p = calc({ ...base, medical: 1250, conveyance: 1600 }, nov2026);
    expect(p.gross).toBe(18000 + 2850);
    expect(p.pfWage).toBe(10000);
    expect(p.medical).toBe(1250);
  });
  it("reduces them for loss-of-pay days", () => {
    const p = calc({ ...base, medical: 1500, conveyance: 1500 }, { ...nov2026, lopDays: 15 });
    expect(p.medical).toBe(750);
    expect(p.conveyance).toBe(750);
  });
});

describe("PF wage ceiling of ₹15,000 and ₹25,000", () => {
  const s = { pfWageCeiling: 15000, pfNewWageCeiling: 25000, pfNewCeilingFrom: "2026-09-17" };
  it("uses the old ceiling before the change and the new one from that month on", () => {
    expect(pfCeilingFor(s, 2026, 8)).toBe(15000);
    expect(pfCeilingFor(s, 2026, 9)).toBe(25000);
    expect(pfCeilingFor(s, 2027, 1)).toBe(25000);
    expect(pfCeilingFor({ pfWageCeiling: 15000 }, 2027, 1)).toBe(15000);
  });
  const rules = (ceiling: number) => {
    const r = defaultRules(2026);
    return { ...r, pf: { ...r.pf, wageCeiling: ceiling } };
  };
  const high = { ...base, basic: 30000, hra: 12000, special: 8000, tdsApplicable: false };
  it("caps PF at ₹1,800 with the ₹15,000 ceiling", () => {
    expect(calc(high, nov2026, ZERO, rules(15000)).pfEmployee).toBe(1800);
  });
  it("caps PF at ₹3,000 with the ₹25,000 ceiling", () => {
    expect(calc(high, nov2026, ZERO, rules(25000)).pfEmployee).toBe(3000);
  });
  it("takes 12% of Basic when Basic is under the ceiling", () => {
    expect(calc({ ...high, basic: 20000 }, nov2026, ZERO, rules(25000)).pfEmployee).toBe(2400);
    expect(calc({ ...high, basic: 12000 }, nov2026, ZERO, rules(15000)).pfEmployee).toBe(1440);
  });
});
