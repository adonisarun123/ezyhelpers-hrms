import type { StatutoryRules, TaxYearRules } from "./rules";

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
  special: number;
  pfApplicable: boolean;
  /** When true (default), PF is on wages capped at the ceiling. */
  pfCapAtCeiling?: boolean;
  esiMode: EsiMode;
  ptApplicable: boolean;
  tdsApplicable: boolean;
  /** ISO date; used to stop EPS once the member reaches the EPS age limit. */
  dateOfBirth?: string | null;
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

export function annualTax(taxableIncome: number, rules: TaxYearRules) {
  const income = Math.max(0, taxableIncome);
  if (income > rules.surchargeThreshold) {
    throw new Error(
      "Projected income is above the surcharge threshold; surcharge is not implemented. Compute TDS manually.",
    );
  }
  let tax = 0;
  let lower = 0;
  for (const slab of rules.slabs) {
    const upper = slab.upTo ?? Infinity;
    if (income > lower) tax += (Math.min(income, upper) - lower) * slab.rate;
    lower = upper;
    if (income <= upper) break;
  }
  // Rebate: nil tax up to the limit; above it, marginal relief caps tax at the excess.
  if (income <= rules.rebateIncomeLimit) {
    tax = Math.max(0, tax - rules.rebateMax);
  } else {
    tax = Math.min(tax, income - rules.rebateIncomeLimit);
  }
  return rupee(tax * (1 + rules.cessRate));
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
  const special = rupee(salary.special * factor);
  const ex = period.extras ?? {};
  const incentive = Math.max(0, rupee(ex.incentive ?? 0));
  const reimbursement = Math.max(0, rupee(ex.reimbursement ?? 0));
  const recovery = Math.max(0, rupee(ex.recovery ?? 0));
  // VERIFY: incentive counts towards ESI contribution, PT and TDS, but not PF wages.
  const gross = basic + hra + special + incentive;
  const fullGross = salary.basic + salary.hra + salary.special;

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

  // Karnataka Professional Tax on gross earned this month.
  let pt = 0;
  if (salary.ptApplicable && gross >= PT.threshold) {
    pt = period.month === 2 ? PT.february : PT.monthly;
  }

  // TDS, new regime: project the year, spread the unpaid tax over the months left.
  let tds = 0;
  let projectedAnnualTax = 0;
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
    const taxable = projectedGross - tax.standardDeduction;
    projectedAnnualTax = annualTax(taxable, tax);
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
    projectedAnnualTax,
    totalDeductions,
    net,
    employerCost: gross + reimbursement + pfEmployerEps + pfEmployerEpf + edli + pfAdmin + esiEmployer,
  };
}

/** Splits a monthly gross into Basic 50%, HRA 40% of Basic, rest Special. */
export function splitGross(gross: number, basicPct = 0.5, hraPctOfBasic = 0.4) {
  const basic = rupee(gross * basicPct);
  const hra = rupee(basic * hraPctOfBasic);
  return { basic, hra, special: gross - basic - hra };
}
