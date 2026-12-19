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

export type PtSlab = { fromGross: number; monthly: number; february: number };
/**
 * Professional Tax. With `slabs` (a state's own table) the slab with the
 * highest `fromGross` at or below the gross applies; an empty list means no PT.
 * Without slabs, the single threshold applies (Karnataka-style).
 */
export type PtRules = { threshold: number; monthly: number; february: number; slabs?: PtSlab[]; state?: string };

/** Matches state names typed differently ("Uttar Pradesh", " uttar  pradesh"). */
export const stateKey = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Slab rows from the database, grouped by state. */
export function groupSlabs(rows: { state: string; fromGross: number; monthly: number; february: number }[]) {
  const out = new Map<string, PtSlab[]>();
  for (const r of rows) {
    const k = stateKey(r.state);
    out.set(k, [...(out.get(k) ?? []), { fromGross: r.fromGross, monthly: r.monthly, february: r.february }]);
  }
  return out;
}

/** Professional Tax for one month's gross. */
export function ptAmount(pt: PtRules, gross: number, month: number) {
  if (pt.slabs) {
    let hit: PtSlab | null = null;
    for (const s of pt.slabs) if (gross >= s.fromGross && (!hit || s.fromGross > hit.fromGross)) hit = s;
    if (!hit) return 0;
    return month === 2 ? hit.february : hit.monthly;
  }
  if (gross < pt.threshold) return 0;
  return month === 2 ? pt.february : pt.monthly;
}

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
  /** Rules for staff who choose the old regime; null until HR fills them in. */
  oldRegime?: OldRegimeRules | null;
};

export type OldRegimeRules = {
  standardDeduction: number;
  slabs: TaxSlab[];
  rebateIncomeLimit: number;
  rebateMax: number;
  cap80c: number;
  cap80d: number;
  capHomeLoanInterest: number;
  cap80ccd1b: number;
  /** HRA exemption limit as a share of Basic: metro cities and elsewhere. */
  hraMetroRate: number;
  hraOtherRate: number;
};

export type StatutoryRules = {
  pf: PfRules;
  esi: EsiRules;
  pt: PtRules;
  /** Tax rules for the payroll month's financial year, or null if not entered. */
  tax: TaxYearRules | null;
};

/**
 * DRAFT: the PF wage ceiling went from ₹15,000 to ₹25,000 from 17 Sep 2026
 * (S.O. 5109(E), as reported; VERIFY with your CA). Employee PF is 12% of
 * Basic up to the ceiling: at most ₹1,800 before, ₹3,000 after.
 */
export const DEFAULT_PF_NEW_CEILING = { wageCeiling: 25000, from: "2026-09-17" };

/**
 * The PF wage ceiling for a payroll month. A raised ceiling applies to the
 * whole month in which it starts (the simpler reading for the September 2026
 * change; some advisers split that month, so VERIFY).
 */
export function pfCeilingFor(
  s: { pfWageCeiling: number; pfNewWageCeiling?: number | null; pfNewCeilingFrom?: string | null },
  year: number,
  month: number,
) {
  if (!s.pfNewWageCeiling || !s.pfNewCeilingFrom) return s.pfWageCeiling;
  const lastDay = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  return s.pfNewCeilingFrom <= lastDay ? s.pfNewWageCeiling : s.pfWageCeiling;
}

/** DRAFT: PF 12% / 12% with EPS 8.33% on wages capped at ₹15,000 (before the raised ceiling). */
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

/**
 * DRAFT: old regime as commonly published (₹2.5L nil slab, 87A rebate up to ₹5L
 * income, ₹50,000 standard deduction, 80C ₹1.5L, home-loan interest ₹2L).
 * 80D here is one combined cap for self, family and parents. Every value needs CA review.
 */
export function defaultOldRegime(): OldRegimeRules {
  return {
    standardDeduction: 50000,
    slabs: [
      { upTo: 250000, rate: 0 },
      { upTo: 500000, rate: 0.05 },
      { upTo: 1000000, rate: 0.2 },
      { upTo: null, rate: 0.3 },
    ],
    rebateIncomeLimit: 500000,
    rebateMax: 12500,
    cap80c: 150000,
    cap80d: 50000,
    capHomeLoanInterest: 200000,
    cap80ccd1b: 50000,
    hraMetroRate: 0.5,
    hraOtherRate: 0.4,
  };
}

export function defaultTaxYear(fyStart: number): TaxYearRules {
  return {
    fyStart,
    standardDeduction: 75000,
    slabs: DEFAULT_SLABS,
    rebateIncomeLimit: 1200000,
    rebateMax: 60000,
    cessRate: 0.04,
    surchargeThreshold: 5000000,
    oldRegime: defaultOldRegime(),
  };
}

export function defaultRules(fyStart: number): StatutoryRules {
  return { pf: DEFAULT_PF, esi: DEFAULT_ESI, pt: DEFAULT_PT, tax: defaultTaxYear(fyStart) };
}
