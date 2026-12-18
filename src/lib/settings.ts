import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { StatutorySettings } from "@/db/schema";
import { pfCeilingFor, type StatutoryRules, type TaxYearRules } from "./payroll/rules";

export async function getStatutorySettings(): Promise<StatutorySettings> {
  const row = await db.query.statutorySettings.findFirst({ where: eq(schema.statutorySettings.id, 1) });
  if (row) return row;
  const [created] = await db.insert(schema.statutorySettings).values({ id: 1 }).onConflictDoNothing().returning();
  return created ?? (await db.query.statutorySettings.findFirst({ where: eq(schema.statutorySettings.id, 1) }))!;
}

/** Names of the statutory fields HR has not filled in yet. */
export function missingRates(s: StatutorySettings): string[] {
  const fields: [keyof StatutorySettings, string][] = [
    ["pfEmployeePct", "PF employee %"], ["pfEmployerPct", "PF employer %"], ["pfEpsPct", "EPS %"],
    ["pfWageCeiling", "PF wage ceiling"], ["pfEdliPct", "EDLI %"], ["pfAdminPct", "PF admin charges %"],
    ["pfEpsAgeLimit", "EPS age limit"], ["esiWageLimit", "ESI wage limit"], ["esiEmployeePct", "ESI employee %"],
    ["esiEmployerPct", "ESI employer %"], ["ptThreshold", "PT threshold"], ["ptMonthly", "PT monthly amount"],
    ["ptFebruary", "PT February amount"],
  ];
  return fields.filter(([k]) => s[k] === null || s[k] === undefined).map(([, l]) => l);
}

export async function getTaxYear(fyStart: number): Promise<TaxYearRules | null> {
  const t = await db.query.taxYears.findFirst({ where: eq(schema.taxYears.fyStart, fyStart) });
  if (!t) return null;
  return {
    fyStart: t.fyStart,
    standardDeduction: t.standardDeduction,
    rebateIncomeLimit: t.rebateIncomeLimit,
    rebateMax: t.rebateMax,
    cessRate: t.cessPct / 100,
    surchargeThreshold: t.surchargeThreshold,
    slabs: t.slabs.map((s) => ({ upTo: s.upTo, rate: s.ratePct / 100 })),
    oldRegime: t.oldRegime ? {
      standardDeduction: t.oldRegime.standardDeduction,
      slabs: t.oldRegime.slabs.map((s) => ({ upTo: s.upTo, rate: s.ratePct / 100 })),
      rebateIncomeLimit: t.oldRegime.rebateIncomeLimit,
      rebateMax: t.oldRegime.rebateMax,
      cap80c: t.oldRegime.cap80c,
      cap80d: t.oldRegime.cap80d,
      capHomeLoanInterest: t.oldRegime.capHomeLoanInterest,
      cap80ccd1b: t.oldRegime.cap80ccd1b,
      hraMetroRate: t.oldRegime.hraMetroPct / 100,
      hraOtherRate: t.oldRegime.hraOtherPct / 100,
    } : null,
  };
}

/**
 * Rules for payroll in a financial year; throws a readable error if any rate is missing.
 * Pass the payroll month so the PF wage ceiling in force that month is used.
 */
export async function loadRules(fyStart: number, period?: { year: number; month: number }): Promise<StatutoryRules> {
  const s = await getStatutorySettings();
  const missing = missingRates(s);
  if (missing.length) {
    throw new Error(`Statutory rates are not filled in yet (${missing.join(", ")}). Enter them in Settings.`);
  }
  const pct = (n: number | null) => (n as number) / 100;
  return {
    pf: {
      employeeRate: pct(s.pfEmployeePct),
      employerRate: pct(s.pfEmployerPct),
      epsRate: pct(s.pfEpsPct),
      wageCeiling: period
        ? pfCeilingFor({ pfWageCeiling: s.pfWageCeiling!, pfNewWageCeiling: s.pfNewWageCeiling, pfNewCeilingFrom: s.pfNewCeilingFrom }, period.year, period.month)
        : s.pfWageCeiling!,
      edliRate: pct(s.pfEdliPct),
      adminRate: pct(s.pfAdminPct),
      epsAgeLimit: s.pfEpsAgeLimit!,
    },
    esi: { wageLimit: s.esiWageLimit!, employeeRate: pct(s.esiEmployeePct), employerRate: pct(s.esiEmployerPct) },
    pt: { threshold: s.ptThreshold!, monthly: s.ptMonthly!, february: s.ptFebruary! },
    tax: await getTaxYear(fyStart),
  };
}
