import { ptAmount, type OldRegimeRules, type StatutoryRules, type TaxSlab, type TaxYearRules } from "./rules";

/** Rupees are whole numbers throughout; this rounds to the nearest rupee. */
const rupee = (n: number) => Math.round(n);
/** Rounds up to the next rupee, ignoring floating-point dust (135.0000001 → 135). */
const ceilRupee = (n: number) => Math.ceil(Math.round(n * 100) / 100);

export type PayrollStatus = "on_payroll" | "off_payroll";
export type EsiMode = "auto" | "yes" | "no";

export type SalaryInput = {
  payrollStatus: PayrollStatus;
  /** Full monthly amounts before loss of pay. */
  basic: number;
  hra: number;
  /** Medical and conveyance allowances: fully taxable, outside PF wages. Optional for older callers. */
  medical?: number;
  conveyance?: number;
  special: number;
  pfApplicable: boolean;
  /** When true (default), PF is on wages capped at the ceiling. */
  pfCapAtCeiling?: boolean;
  esiMode: EsiMode;
  ptApplicable: boolean;
  tdsApplicable: boolean;
  /** ISO date; used to stop EPS once the member reaches the EPS age limit. */
  dateOfBirth?: string | null;
  /** HR-approved declaration for the financial year; none means new regime. */
  declaration?: Declaration | null;
};

export type Declaration = {
  regime: "new" | "old";
  rentMonthly: number;
  metroCity: boolean;
  sec80c: number;
  sec80d: number;
  homeLoanInterest: number;
  nps80ccd1b: number;
};

/** Amounts for one financial year used to work out income tax. */
export type AnnualIncome = {
  gross: number;
  basic: number;
  hra: number;
  /** Professional tax paid in the year (deductible in the old regime only). */
  professionalTax: number;
  /** Months of rent counted for the HRA exemption. */
  rentMonths: number;
};

export type TaxWorking = {
  regime: "new" | "old";
  gross: number;
  hraExemption: number;
  standardDeduction: number;
  professionalTax: number;
  incomeFromSalary: number;
  homeLoanInterest: number;
  sec80c: number;
  sec80d: number;
  sec80ccd1b: number;
  taxableIncome: number;
  taxBeforeRebate: number;
  rebate: number;
  cess: number;
  tax: number;
};

export type PeriodInput = {
  year: number;
  /** 1 = January … 12 = December */
  month: number;
  /** Loss-of-pay days; may be fractional (half days). */
  lopDays: number;
  /** One-off amounts HR enters for this month only (whole rupees). */
  extras?: Extras;
};

export type Extras = {
  /** Bonus, incentive or arrears: taxable, part of gross, not part of PF wages. */
  incentive?: number;
  /** Expense reimbursement: added to take-home, not taxed, not part of gross. */
  reimbursement?: number;
  /** Advance or loan recovery and other deductions from take-home. */
  recovery?: number;
};

export type YtdInput = {
  /** Gross already paid in this financial year, before this month. */
  grossPaid: number;
  /** TDS already deducted in this financial year, before this month. */
  tdsDeducted: number;
};

export type PayslipCalc = {
  daysInMonth: number;
  lopDays: number;
  paidDays: number;
  basic: number;
  hra: number;
  medical: number;
  conveyance: number;
  special: number;
  incentive: number;
  reimbursement: number;
  recovery: number;
  gross: number;
  pfWage: number;
  epsWage: number;
  edliWage: number;
  pfEmployee: number;
  pfEmployerEps: number;
  pfEmployerEpf: number;
  edli: number;
  pfAdmin: number;
  esiWage: number;
  esiEmployee: number;
  esiEmployer: number;
  pt: number;
  tds: number;
  taxRegime: "new" | "old";
  projectedAnnualTax: number;
  totalDeductions: number;
  net: number;
  employerCost: number;
};

export class OffPayrollError extends Error {
  constructor() {
    super("This employee is not on payroll, so no salary slip can be generated.");
  }
}

export function daysInMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Financial year (April to March) that a month belongs to, by its first year. */
export function financialYearOf(year: number, month: number) {
  return month >= 4 ? year : year - 1;
}

/** Months left in the financial year, counting the given month. */
export function monthsRemainingInFy(month: number) {
  return month >= 4 ? 16 - month : 4 - month;
}

type SlabRules = {
  slabs: TaxSlab[];
  rebateIncomeLimit: number;
  rebateMax: number;
  cessRate: number;
  surchargeThreshold: number;
};

/** Tax on income by slabs, with the rebate (and new-regime marginal relief) and cess. */
export function taxOnIncome(taxableIncome: number, rules: SlabRules, marginalRelief = true) {
  const income = Math.max(0, taxableIncome);
  if (income > rules.surchargeThreshold) {
    throw new Error(
      "Projected income is above the surcharge threshold; surcharge is not implemented. Compute TDS manually.",
    );
  }
  let base = 0;
  let lower = 0;
  for (const slab of rules.slabs) {
    const upper = slab.upTo ?? Infinity;
    if (income > lower) base += (Math.min(income, upper) - lower) * slab.rate;
    lower = upper;
    if (income <= upper) break;
  }
  base = rupee(base);
  let afterRebate = base;
  if (income <= rules.rebateIncomeLimit) {
    afterRebate = Math.max(0, base - rules.rebateMax);
  } else if (marginalRelief) {
    // New regime: tax above the rebate limit cannot exceed the income above it.
    afterRebate = Math.min(base, income - rules.rebateIncomeLimit);
  }
  const cess = rupee(afterRebate * rules.cessRate);
  return { base, rebate: base - afterRebate, cess, tax: afterRebate + cess };
}

export function annualTax(taxableIncome: number, rules: TaxYearRules) {
  return taxOnIncome(taxableIncome, rules).tax;
}

/** HRA exemption: least of HRA received, rent minus 10% of Basic, and 50%/40% of Basic. */
export function hraExemption(basic: number, hra: number, rentPaid: number, metro: boolean, old: OldRegimeRules) {
  if (rentPaid <= 0 || hra <= 0) return 0;
  return Math.max(0, rupee(Math.min(hra, rentPaid - 0.1 * basic, basic * (metro ? old.hraMetroRate : old.hraOtherRate))));
}

/** Full income-tax working for a year under the employee's chosen regime. */
export function taxWorking(income: AnnualIncome, decl: Declaration | null | undefined, tax: TaxYearRules): TaxWorking {
  const fy = `${tax.fyStart}-${String(tax.fyStart + 1).slice(2)}`;
  if (decl?.regime === "old") {
    const old = tax.oldRegime;
    if (!old) {
      throw new Error(`Old-regime tax rules for FY ${fy} are not set. Add them in Settings, or move this employee to the new regime.`);
    }
    const hraEx = hraExemption(income.basic, income.hra, decl.rentMonthly * income.rentMonths, decl.metroCity, old);
    const std = Math.min(old.standardDeduction, income.gross);
    const incomeFromSalary = Math.max(0, income.gross - hraEx - std - income.professionalTax);
    const homeLoan = Math.min(decl.homeLoanInterest, old.capHomeLoanInterest);
    const c = Math.min(decl.sec80c, old.cap80c);
    const d = Math.min(decl.sec80d, old.cap80d);
    const n = Math.min(decl.nps80ccd1b, old.cap80ccd1b);
    const taxable = Math.max(0, incomeFromSalary - homeLoan - c - d - n);
    const t = taxOnIncome(taxable, { ...old, cessRate: tax.cessRate, surchargeThreshold: tax.surchargeThreshold }, false);
    return {
      regime: "old", gross: income.gross, hraExemption: hraEx, standardDeduction: std, professionalTax: income.professionalTax,
      incomeFromSalary, homeLoanInterest: homeLoan, sec80c: c, sec80d: d, sec80ccd1b: n, taxableIncome: taxable,
      taxBeforeRebate: t.base, rebate: t.rebate, cess: t.cess, tax: t.tax,
    };
  }
  const std = Math.min(tax.standardDeduction, income.gross);
  const taxable = Math.max(0, income.gross - std);
  const t = taxOnIncome(taxable, tax);
  return {
    regime: "new", gross: income.gross, hraExemption: 0, standardDeduction: std, professionalTax: 0,
    incomeFromSalary: taxable, homeLoanInterest: 0, sec80c: 0, sec80d: 0, sec80ccd1b: 0, taxableIncome: taxable,
    taxBeforeRebate: t.base, rebate: t.rebate, cess: t.cess, tax: t.tax,
  };
}

/** True once the person has reached `age` on or before the 1st of the month. */
export function reachedAge(dob: string | null | undefined, age: number, year: number, month: number) {
  if (!dob) return false;
  const [y, m, d] = dob.split("-").map(Number);
  if (!y || !m || !d) return false;
  const birthday = Date.UTC(y + age, m - 1, d);
  return birthday <= Date.UTC(year, month - 1, 1);
}

export function computePayslip(
  salary: SalaryInput,
  period: PeriodInput,
  ytd: YtdInput,
  rules: StatutoryRules,
): PayslipCalc {
  const { pf: PF, esi: ESI, pt: PT } = rules;
  if (salary.payrollStatus !== "on_payroll") throw new OffPayrollError();

  const dim = daysInMonth(period.year, period.month);
  if (period.lopDays < 0 || period.lopDays > dim) {
    throw new Error(`Loss-of-pay days must be between 0 and ${dim}.`);
  }
  const paidDays = dim - period.lopDays;
  const factor = paidDays / dim;

  const basic = rupee(salary.basic * factor);
  const hra = rupee(salary.hra * factor);
  const medical = rupee((salary.medical ?? 0) * factor);
  const conveyance = rupee((salary.conveyance ?? 0) * factor);
  const special = rupee(salary.special * factor);
  const ex = period.extras ?? {};
  const incentive = Math.max(0, rupee(ex.incentive ?? 0));
  const reimbursement = Math.max(0, rupee(ex.reimbursement ?? 0));
  const recovery = Math.max(0, rupee(ex.recovery ?? 0));
  // VERIFY: incentive counts towards ESI contribution, PT and TDS, but not PF wages.
  const gross = basic + hra + medical + conveyance + special + incentive;
  const fullGross = monthlyGross(salary);

  // Provident Fund
  let pfWage = 0, epsWage = 0, edliWage = 0;
  let pfEmployee = 0, pfEmployerEps = 0, pfEmployerEpf = 0, edli = 0, pfAdmin = 0;
  if (salary.pfApplicable) {
    const capped = salary.pfCapAtCeiling ?? true;
    pfWage = capped ? Math.min(basic, PF.wageCeiling) : basic;
    const ceilingWage = Math.min(pfWage, PF.wageCeiling);
    edliWage = ceilingWage;
    epsWage = reachedAge(salary.dateOfBirth, PF.epsAgeLimit, period.year, period.month) ? 0 : ceilingWage;
    pfEmployee = rupee(pfWage * PF.employeeRate);
    pfEmployerEps = rupee(epsWage * PF.epsRate);
    pfEmployerEpf = rupee(pfWage * PF.employerRate) - pfEmployerEps;
    edli = rupee(ceilingWage * PF.edliRate);
    pfAdmin = rupee(pfWage * PF.adminRate);
  }

  // ESI: eligibility on full monthly gross; contribution on gross earned.
  const esiCovered =
    salary.esiMode === "yes" || (salary.esiMode === "auto" && fullGross <= ESI.wageLimit);
  let esiWage = 0, esiEmployee = 0, esiEmployer = 0;
  if (esiCovered && gross > 0) {
    esiWage = gross;
    // VERIFY: ESIC rounds contributions up to the next rupee.
    esiEmployee = ceilRupee(gross * ESI.employeeRate);
    esiEmployer = ceilRupee(gross * ESI.employerRate);
  }

  // Professional Tax on gross earned this month, by the rules of the employee's state.
  const pt = salary.ptApplicable ? ptAmount(PT, gross, period.month) : 0;

  // TDS: project the year, spread the unpaid tax over the months left.
  let tds = 0;
  let projectedAnnualTax = 0;
  const regime = salary.declaration?.regime ?? "new";
  if (salary.tdsApplicable) {
    const fy = financialYearOf(period.year, period.month);
    const tax = rules.tax;
    if (!tax || tax.fyStart !== fy) {
      throw new Error(
        `Income-tax slabs for FY ${fy}-${String(fy + 1).slice(2)} are not set. Add them in Settings.`,
      );
    }
    const remaining = monthsRemainingInFy(period.month);
    const projectedGross = ytd.grossPaid + gross + fullGross * (remaining - 1);
    // VERIFY: for the old regime, Basic/HRA/PT are annualised from the current salary (12 months).
    const ptAnnual = salary.ptApplicable ? ptAmount(PT, fullGross, 1) * 11 + ptAmount(PT, fullGross, 2) : 0;
    projectedAnnualTax = taxWorking(
      { gross: projectedGross, basic: salary.basic * 12, hra: salary.hra * 12, professionalTax: ptAnnual, rentMonths: 12 },
      salary.declaration,
      tax,
    ).tax;
    tds = Math.max(0, rupee((projectedAnnualTax - ytd.tdsDeducted) / remaining));
  }

  const totalDeductions = pfEmployee + esiEmployee + pt + tds + recovery;
  const net = gross + reimbursement - totalDeductions;
  if (net < 0 && recovery > 0) {
    throw new Error("Deductions are more than this month's pay. Reduce the recovery amount.");
  }
  return {
    daysInMonth: dim,
    lopDays: period.lopDays,
    paidDays,
    basic,
    hra,
    medical,
    conveyance,
    special,
    incentive,
    reimbursement,
    recovery,
    gross,
    pfWage,
    epsWage,
    edliWage,
    pfEmployee,
    pfEmployerEps,
    pfEmployerEpf,
    edli,
    pfAdmin,
    esiWage,
    esiEmployee,
    esiEmployer,
    pt,
    tds,
    taxRegime: regime,
    projectedAnnualTax,
    totalDeductions,
    net,
    employerCost: gross + reimbursement + pfEmployerEps + pfEmployerEpf + edli + pfAdmin + esiEmployer,
  };
}

/** Full monthly gross from the salary parts. */
export function monthlyGross(s: { basic: number; hra: number; medical?: number; conveyance?: number; special: number }) {
  return s.basic + s.hra + (s.medical ?? 0) + (s.conveyance ?? 0) + s.special;
}

/** Fixed allowances used by the standard split (VERIFY with your CA; both are taxable today). */
export const STANDARD_MEDICAL = 1250;
export const STANDARD_CONVEYANCE = 1600;

/**
 * Splits a monthly gross into Basic 50%, HRA 40% of Basic, Medical ₹1,250,
 * Conveyance ₹1,600 and the rest as Special allowance. Small salaries get
 * smaller fixed allowances so Special never goes below zero.
 */
export function splitGross(gross: number, basicPct = 0.5, hraPctOfBasic = 0.4) {
  const g = Math.max(0, rupee(gross));
  const basic = rupee(g * basicPct);
  const hra = rupee(basic * hraPctOfBasic);
  let left = g - basic - hra;
  const conveyance = Math.min(STANDARD_CONVEYANCE, left);
  left -= conveyance;
  const medical = Math.min(STANDARD_MEDICAL, left);
  left -= medical;
  return { basic, hra, medical, conveyance, special: left };
}
