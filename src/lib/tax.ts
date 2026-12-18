import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Employee, TaxDeclaration } from "@/db/schema";
import { todayIst } from "./dates";
import { fyLabel } from "./tax-format";

export { fyLabel };
import { financialYearOf, monthlyGross, taxWorking, type Declaration, type TaxWorking } from "./payroll/engine";
import { getStatutorySettings, getTaxYear } from "./settings";


export function currentFy() {
  const [y, m] = todayIst().split("-").map(Number);
  return financialYearOf(y, m);
}

/** Financial-year months in order: April of fy … March of fy+1. */
export const fyMonths = (fy: number) =>
  Array.from({ length: 12 }, (_, i) => ({ year: i < 9 ? fy : fy + 1, month: ((i + 3) % 12) + 1 }));

export function toDeclaration(d: TaxDeclaration | null | undefined): Declaration | null {
  return d ? {
    regime: d.regime, rentMonthly: d.rentMonthly, metroCity: d.metroCity, sec80c: d.sec80c, sec80d: d.sec80d,
    homeLoanInterest: d.homeLoanInterest, nps80ccd1b: d.nps80ccd1b,
  } : null;
}

/**
 * Rough yearly tax under each regime from the current monthly salary, to help
 * an employee choose. Returns null when the year's tax rules are not set.
 */
export async function regimeEstimate(e: Employee, fy: number, d: Declaration | null) {
  const tax = await getTaxYear(fy);
  if (!tax) return null;
  const s = await getStatutorySettings();
  const gross = monthlyGross(e) * 12;
  const pt = e.ptApplicable && s.ptThreshold !== null && monthlyGross(e) >= s.ptThreshold
    ? (s.ptMonthly ?? 0) * 11 + (s.ptFebruary ?? 0) : 0;
  const income = { gross, basic: e.basic * 12, hra: e.hra * 12, professionalTax: pt, rentMonths: 12 };
  const base: Declaration = d ?? { regime: "new", rentMonthly: 0, metroCity: false, sec80c: 0, sec80d: 0, homeLoanInterest: 0, nps80ccd1b: 0 };
  const safe = (r: "new" | "old") => {
    try { return taxWorking(income, { ...base, regime: r }, tax).tax; } catch { return null; }
  };
  return { newTax: safe("new"), oldTax: safe("old"), oldAvailable: !!tax.oldRegime };
}

export type Form16Month = { year: number; month: number; gross: number; tds: number; bsr: string | null; challan: string | null; depositDate: string | null };

export type Form16 = {
  employee: Employee;
  fy: number;
  months: Form16Month[];
  periodFrom: string | null;
  periodTo: string | null;
  basic: number; hra: number; medical: number; conveyance: number; special: number; incentive: number;
  openingGross: number; openingTds: number;
  professionalTax: number;
  tdsDeducted: number;
  declaration: TaxDeclaration | null;
  working: TaxWorking | null;
  error: string | null;
};

/** Year figures for Form 16 Part B, from finalized payslips and opening balances. */
export async function form16For(employeeId: number, fy: number): Promise<Form16 | null> {
  const employee = await db.query.employees.findFirst({ where: eq(schema.employees.id, employeeId) });
  if (!employee) return null;
  const rows = await db.select({ p: schema.payslips, r: schema.payrollRuns }).from(schema.payslips)
    .innerJoin(schema.payrollRuns, eq(schema.payslips.runId, schema.payrollRuns.id))
    .where(and(eq(schema.payslips.employeeId, employeeId), eq(schema.payrollRuns.status, "finalized")))
    .orderBy(asc(schema.payrollRuns.year), asc(schema.payrollRuns.month));
  const inFy = rows.filter(({ r }) => financialYearOf(r.year, r.month) === fy);
  const sum = (f: (p: (typeof inFy)[number]["p"]) => number) => inFy.reduce((a, x) => a + f(x.p), 0);
  const opening = employee.openingFy === fy;
  const openingGross = opening ? employee.openingGross : 0;
  const openingTds = opening ? employee.openingTds : 0;
  const declaration = (await db.query.taxDeclarations.findFirst({
    where: and(eq(schema.taxDeclarations.employeeId, employeeId), eq(schema.taxDeclarations.fyStart, fy)),
  })) ?? null;
  const approved = declaration?.status === "approved" ? declaration : null;

  const medical = sum((p) => p.medical), conveyance = sum((p) => p.conveyance);
  const basic = sum((p) => p.basic), hra = sum((p) => p.hra), special = sum((p) => p.special), incentive = sum((p) => p.incentive);
  const professionalTax = sum((p) => p.pt);
  const gross = sum((p) => p.gross) + openingGross;
  const tax = await getTaxYear(fy);
  let working: TaxWorking | null = null;
  let error: string | null = null;
  if (!tax) error = `Income-tax rules for ${fyLabel(fy)} are not set in Settings.`;
  else {
    try {
      // VERIFY: opening-balance pay is treated as Special for the HRA calculation (its split is unknown).
      working = taxWorking({ gross, basic, hra, professionalTax, rentMonths: inFy.length }, toDeclaration(approved), tax);
    } catch (e) {
      error = (e as Error).message;
    }
  }
  const last = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return {
    employee, fy, declaration,
    months: inFy.map(({ p, r }) => ({
      year: r.year, month: r.month, gross: p.gross, tds: p.tds,
      bsr: r.tdsBsrCode, challan: r.tdsChallanSerial, depositDate: r.tdsDepositDate,
    })),
    periodFrom: inFy.length ? `${inFy[0].r.year}-${String(inFy[0].r.month).padStart(2, "0")}-01` : null,
    periodTo: inFy.length ? last(inFy[inFy.length - 1].r.year, inFy[inFy.length - 1].r.month) : null,
    basic, hra, medical, conveyance, special, incentive, openingGross, openingTds, professionalTax,
    tdsDeducted: sum((p) => p.tds) + openingTds,
    working, error,
  };
}
