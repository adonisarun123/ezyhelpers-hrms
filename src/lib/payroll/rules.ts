/**
 * Statutory payroll rule types and the DRAFT defaults used to pre-fill
 * Settings. The live values come from the database (Settings page), where HR
 * enters them; these defaults are only placeholders until a chartered
 * accountant confirms them. Rates here are fractions (0.12 = 12%).
 */

export type PfRules = {
  employeeRate: number;
  employerRate: number;
  epsRate: number;
  wageCeiling: number;
  edliRate: number;
  adminRate: number;
  /** EPS stops once a member has reached this age. */
  epsAgeLimit: number;
};

export type EsiRules = { wageLimit: number; employeeRate: number; employerRate: number };

export type PtRules = { threshold: number; monthly: number; february: number };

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

export type StatutoryRules = {
  pf: PfRules;
  esi: EsiRules;
  pt: PtRules;
  /** Tax rules for the payroll month's financial year, or null if not entered. */
  tax: TaxYearRules | null;
};

/** DRAFT: PF 12% / 12% with EPS 8.33% on wages capped at ₹15,000. */
export const DEFAULT_PF: PfRules = {
  employeeRate: 0.12,
  employerRate: 0.12,
  epsRate: 0.0833,
  wageCeiling: 15000,
  edliRate: 0.005,
  adminRate: 0.005,
  epsAgeLimit: 58,
};

/** DRAFT: ESI at ₹21,000 gross or less, 0.75% employee, 3.25% employer. */
export const DEFAULT_ESI: EsiRules = { wageLimit: 21000, employeeRate: 0.0075, employerRate: 0.0325 };

/** DRAFT: Karnataka PT, ₹200 a month (₹300 in February) from ₹25,000 gross. */
export const DEFAULT_PT: PtRules = { threshold: 25000, monthly: 200, february: 300 };

/** DRAFT: new tax regime slabs as published for FY 2025-26 and reported unchanged for FY 2026-27. */
export const DEFAULT_SLABS: TaxSlab[] = [
  { upTo: 400000, rate: 0 },
  { upTo: 800000, rate: 0.05 },
  { upTo: 1200000, rate: 0.1 },
  { upTo: 1600000, rate: 0.15 },
  { upTo: 2000000, rate: 0.2 },
  { upTo: 2400000, rate: 0.25 },
  { upTo: null, rate: 0.3 },
];

export function defaultTaxYear(fyStart: number): TaxYearRules {
  return {
    fyStart,
    standardDeduction: 75000,
    slabs: DEFAULT_SLABS,
    rebateIncomeLimit: 1200000,
    rebateMax: 60000,
    cessRate: 0.04,
    surchargeThreshold: 5000000,
  };
}

export function defaultRules(fyStart: number): StatutoryRules {
  return { pf: DEFAULT_PF, esi: DEFAULT_ESI, pt: DEFAULT_PT, tax: defaultTaxYear(fyStart) };
}
