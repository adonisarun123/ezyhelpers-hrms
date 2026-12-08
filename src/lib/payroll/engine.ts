import { ESI, KARNATAKA_PT, PF, taxRulesFor, type TaxYearRules } from "./rules";

/** Rupees are whole numbers throughout; this rounds to the nearest rupee. */
const rupee = (n: number) => Math.round(n);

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
};

export type PeriodInput = {
  year: number;
  /** 1 = January … 12 = December */
  month: number;
  lopDays: number;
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
  gross: number;
  pfWage: number;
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

export function computePayslip(
  salary: SalaryInput,
  period: PeriodInput,
  ytd: YtdInput = { grossPaid: 0, tdsDeducted: 0 },
): PayslipCalc {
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
  const gross = basic + hra + special;
  const fullGross = salary.basic + salary.hra + salary.special;

  // Provident Fund
  let pfWage = 0, pfEmployee = 0, pfEmployerEps = 0, pfEmployerEpf = 0, edli = 0, pfAdmin = 0;
  if (salary.pfApplicable) {
    const capped = salary.pfCapAtCeiling ?? true;
    pfWage = capped ? Math.min(basic, PF.wageCeiling) : basic;
    const ceilingWage = Math.min(pfWage, PF.wageCeiling);
    pfEmployee = rupee(pfWage * PF.employeeRate);
    pfEmployerEps = rupee(ceilingWage * PF.epsRate);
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
    esiEmployee = Math.ceil(gross * ESI.employeeRate);
    esiEmployer = Math.ceil(gross * ESI.employerRate);
  }

  // Karnataka Professional Tax on gross earned this month.
  let pt = 0;
  if (salary.ptApplicable && gross >= KARNATAKA_PT.threshold) {
    pt = period.month === 2 ? KARNATAKA_PT.february : KARNATAKA_PT.monthly;
  }

  // TDS, new regime: project the year, spread the unpaid tax over the months left.
  let tds = 0;
  let projectedAnnualTax = 0;
  if (salary.tdsApplicable) {
    const rules = taxRulesFor(financialYearOf(period.year, period.month));
    const remaining = monthsRemainingInFy(period.month);
    const projectedGross = ytd.grossPaid + gross + fullGross * (remaining - 1);
    const taxable = projectedGross - rules.standardDeduction;
    projectedAnnualTax = annualTax(taxable, rules);
    tds = Math.max(0, rupee((projectedAnnualTax - ytd.tdsDeducted) / remaining));
  }

  const totalDeductions = pfEmployee + esiEmployee + pt + tds;
  return {
    daysInMonth: dim,
    lopDays: period.lopDays,
    paidDays,
    basic,
    hra,
    special,
    gross,
    pfWage,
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
    net: gross - totalDeductions,
    employerCost: gross + pfEmployerEps + pfEmployerEpf + edli + pfAdmin + esiEmployer,
  };
}

/** Splits a monthly gross into Basic 50%, HRA 40% of Basic, rest Special. */
export function splitGross(gross: number, basicPct = 0.5, hraPctOfBasic = 0.4) {
  const basic = rupee(gross * basicPct);
  const hra = rupee(basic * hraPctOfBasic);
  return { basic, hra, special: gross - basic - hra };
}
