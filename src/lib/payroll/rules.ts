/**
 * Statutory payroll rules for EzyHelpers (India, Karnataka).
 *
 * ⚠️ CA-VERIFY: every number in this file must be checked by a chartered
 * accountant before real salaries are processed, and re-checked whenever
 * the government changes a rate. Each value carries a VERIFY note with the
 * assumption it is based on. Nothing outside this file hard-codes a rate.
 *
 * Last reviewed by: (nobody yet)  — update this line after the CA review.
 */

export const PF = {
  /** VERIFY: employee EPF contribution, 12% of PF wages. */
  employeeRate: 0.12,
  /** VERIFY: employer total is 12%; 8.33% goes to EPS (pension), the rest to EPF. */
  employerRate: 0.12,
  epsRate: 0.0833,
  /** VERIFY: statutory wage ceiling for PF and EPS, ₹15,000 a month. */
  wageCeiling: 15000,
  /** VERIFY: EDLI 0.5% of wages up to the ceiling, paid by the employer. */
  edliRate: 0.005,
  /** VERIFY: EPF admin charges 0.5% of PF wages, paid by the employer. */
  adminRate: 0.005,
} as const;

export const ESI = {
  /** VERIFY: ESI applies when monthly gross wages are ₹21,000 or less. */
  wageLimit: 21000,
  /** VERIFY: employee 0.75%, employer 3.25% of gross wages. */
  employeeRate: 0.0075,
  employerRate: 0.0325,
} as const;

/**
 * VERIFY: Karnataka Professional Tax, as understood for April 2025 onward:
 * nil below ₹25,000 gross a month; ₹200 a month at ₹25,000 or more,
 * ₹300 in February, so ₹2,500 a year.
 */
export const KARNATAKA_PT = {
  threshold: 25000,
  monthly: 200,
  february: 300,
} as const;

export type TaxSlab = { upTo: number | null; rate: number };

export type TaxYearRules = {
  /** First calendar year of the financial year, e.g. 2026 for FY 2026-27. */
  fyStart: number;
  standardDeduction: number;
  slabs: TaxSlab[];
  /** Rebate makes tax nil when taxable income is at or below this. */
  rebateIncomeLimit: number;
  rebateMax: number;
  cessRate: number;
  /** Surcharge is not implemented; payroll refuses incomes above this. */
  surchargeThreshold: number;
};

/**
 * VERIFY: New tax regime (section 115BAC, section 202 of the Income-tax
 * Act 2025). Slabs as published for FY 2025-26 and reported as unchanged
 * by Budget 2026 for FY 2026-27. Standard deduction ₹75,000, rebate up to
 * ₹60,000 for taxable income up to ₹12 lakh with marginal relief, 4% cess.
 */
const NEW_REGIME_2025_SLABS: TaxSlab[] = [
  { upTo: 400000, rate: 0 },
  { upTo: 800000, rate: 0.05 },
  { upTo: 1200000, rate: 0.1 },
  { upTo: 1600000, rate: 0.15 },
  { upTo: 2000000, rate: 0.2 },
  { upTo: 2400000, rate: 0.25 },
  { upTo: null, rate: 0.3 },
];

export const NEW_REGIME: Record<number, TaxYearRules> = {
  2025: {
    fyStart: 2025,
    standardDeduction: 75000,
    slabs: NEW_REGIME_2025_SLABS,
    rebateIncomeLimit: 1200000,
    rebateMax: 60000,
    cessRate: 0.04,
    surchargeThreshold: 5000000,
  },
  2026: {
    fyStart: 2026,
    standardDeduction: 75000,
    slabs: NEW_REGIME_2025_SLABS,
    rebateIncomeLimit: 1200000,
    rebateMax: 60000,
    cessRate: 0.04,
    surchargeThreshold: 5000000,
  },
};

export function taxRulesFor(fyStart: number): TaxYearRules {
  const rules = NEW_REGIME[fyStart];
  if (!rules) {
    throw new Error(
      `No income-tax rules configured for FY ${fyStart}-${String(fyStart + 1).slice(2)}. ` +
        `Add them to src/lib/payroll/rules.ts after a CA confirms the slabs.`,
    );
  }
  return rules;
}
