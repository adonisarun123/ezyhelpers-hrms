import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Employee } from "@/db/schema";
import { payrollSummaries } from "../attendance";
import { loadRules } from "../settings";
import { computePayslip, financialYearOf, monthlyGross } from "./engine";
import { groupSlabs, pfCeilingFor, stateKey, type PtRules } from "./rules";

const { employees, payrollRuns, payslips } = schema;

/**
 * Pay and TDS already counted in this financial year, before this month.
 * Uses finalized payslips, plus the employee's opening balances when they
 * are set for this financial year. Months before this one with no payslip
 * and no opening balance are assumed to have been paid at the current
 * salary with no TDS deducted, and are reported back as a warning.
 */
async function ytdFor(e: Employee, year: number, month: number) {
  const fy = financialYearOf(year, month);
  const idx = (y: number, m: number) => (y - fy) * 12 + (m - 4); // 0 = April
  const current = idx(year, month);
  const rows = await db
    .select({ gross: payslips.gross, tds: payslips.tds, y: payrollRuns.year, m: payrollRuns.month })
    .from(payslips)
    .innerJoin(payrollRuns, eq(payslips.runId, payrollRuns.id))
    .where(and(eq(payslips.employeeId, e.id), eq(payrollRuns.status, "finalized")));

  let grossPaid = 0;
  let tdsDeducted = 0;
  const covered = new Set<number>();
  for (const r of rows) {
    const i = idx(r.y, r.m);
    if (i >= 0 && i < current) {
      grossPaid += r.gross;
      tdsDeducted += r.tds;
      covered.add(i);
    }
  }

  let warning: string | null = null;
  if (e.openingFy === fy) {
    grossPaid += e.openingGross;
    tdsDeducted += e.openingTds;
  } else {
    let first = 0;
    if (e.dateOfJoining) {
      const [jy, jm] = e.dateOfJoining.split("-").map(Number);
      first = Math.max(0, idx(jy, jm));
    }
    let missing = 0;
    for (let i = first; i < current; i++) if (!covered.has(i)) missing++;
    if (missing > 0) {
      grossPaid += missing * monthlyGross(e);
      warning = `${missing} earlier month(s) this financial year have no payslip here; TDS assumes they were paid at the current salary with no tax deducted. Enter opening balances on the employee page if that is wrong.`;
    }
  }
  return { grossPaid, tdsDeducted, warning };
}

function eligibleOn(e: Employee, year: number, month: number) {
  const start = `${year}-${String(month).padStart(2, "0")}-01`;
  const end = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  if (e.payrollStatus !== "on_payroll") return false;
  if (e.dateOfJoining && e.dateOfJoining > end) return false;
  if (e.dateOfExit && e.dateOfExit < start) return false;
  return true;
}

/** What HR can enter per employee for a month. */
export type MonthInput = {
  lop?: number;
  incentive?: number;
  reimbursement?: number;
  recovery?: number;
  note?: string | null;
};

/**
 * (Re)computes every payslip in a draft run. `inputs` maps employee id to
 * what HR entered. Without an entered LOP, fromAttendance takes LOP from the
 * attendance and leave records; otherwise employees keep their previous
 * values. One-off amounts not entered are kept from the previous calculation.
 */
export async function calculateRun(
  runId: number,
  inputs: Record<number, MonthInput> = {},
  opts: { fromAttendance?: boolean } = {},
) {
  const run = await db.query.payrollRuns.findFirst({ where: eq(payrollRuns.id, runId) });
  if (!run) throw new Error("Payroll run not found");
  if (run.status !== "draft") throw new Error("This payroll run is already finalized");

  const existing = await db.select().from(payslips).where(eq(payslips.runId, runId));
  const prev = new Map(existing.map((p) => [p.employeeId, p]));

  const eligible = (await db.select().from(employees)).filter((e) =>
    eligibleOn(e, run.year, run.month),
  );
  // Final pay on hold (e.g. absconding): left out until HR clears the hold.
  const held = eligible.filter((e) => e.holdFinalPay);
  const staff = eligible.filter((e) => !e.holdFinalPay);
  const rules = await loadRules(financialYearOf(run.year, run.month), { year: run.year, month: run.month });
  const fromAttendance = opts.fromAttendance ? (await payrollSummaries(staff, run.year, run.month)).summaries : null;
  const fy = financialYearOf(run.year, run.month);
  const decls = new Map((await db.select().from(schema.taxDeclarations).where(eq(schema.taxDeclarations.fyStart, fy)))
    .map((d) => [d.employeeId, d]));

  const errors: string[] = [];
  const warnings: string[] = [];
  for (const e of held) {
    warnings.push(`${e.empCode} ${e.name}: final pay is on hold, so no payslip was made. Clear the hold on their profile to include them.`);
  }
  // Professional Tax follows the state of each person's office (Settings > Offices).
  const officeList = await db.select().from(schema.offices);
  const stateOf = new Map(officeList.map((o) => [o.id, o.state?.trim() || null]));
  const slabsByState = groupSlabs(await db.select().from(schema.ptSlabs));
  const ptFor = (e: Employee): PtRules => {
    const state = e.officeId ? stateOf.get(e.officeId) : null;
    const slabs = state ? slabsByState.get(stateKey(state)) : undefined;
    return slabs ? { ...rules.pt, slabs, state: state! } : rules.pt;
  };
  const noRules = staff.filter((e) => {
    const st = e.ptApplicable && e.officeId ? stateOf.get(e.officeId) : null;
    return st && !/karnataka/i.test(st) && !slabsByState.has(stateKey(st));
  });
  if (noRules.length) {
    warnings.push(`${noRules.length} employee(s) work in ${[...new Set(noRules.map((e) => stateOf.get(e.officeId!)))].join(", ")}, which has no Professional Tax slabs yet, so the Karnataka rates were used. Add that state's slabs under Settings > Offices (a single ₹0 slab if the state has no PT), or turn PT off on their Salary tab.`);
  }
  const settingsRow = await db.query.statutorySettings.findFirst();
  if (settingsRow?.pfNewCeilingFrom && settingsRow.pfWageCeiling && settingsRow.pfNewWageCeiling) {
    const [fy, fm] = settingsRow.pfNewCeilingFrom.split("-").map(Number);
    if (fy === run.year && fm === run.month && !settingsRow.pfNewCeilingFrom.endsWith("-01")) {
      warnings.push(`The PF wage ceiling changes partway through this month (from ${settingsRow.pfNewCeilingFrom}). Payroll uses the new ceiling of ₹${pfCeilingFor({ pfWageCeiling: settingsRow.pfWageCeiling, pfNewWageCeiling: settingsRow.pfNewWageCeiling, pfNewCeilingFrom: settingsRow.pfNewCeilingFrom }, run.year, run.month).toLocaleString("en-IN")} for the whole month. Confirm this with your CA.`);
    }
  }
  await db.transaction(async (tx) => {
    await tx.delete(payslips).where(eq(payslips.runId, runId));
    for (const e of staff) {
      const inp = inputs[e.id] ?? {};
      const old = prev.get(e.id);
      const lop = inp.lop ?? fromAttendance?.get(e.id)?.lop ?? old?.lopDays ?? 0;
      const extras = {
        incentive: inp.incentive ?? old?.incentive ?? 0,
        reimbursement: inp.reimbursement ?? old?.reimbursement ?? 0,
        recovery: inp.recovery ?? old?.recovery ?? 0,
      };
      const note = inp.note !== undefined ? inp.note || null : (old?.extrasNote ?? null);
      try {
        const ytd = await ytdFor(e, run.year, run.month);
        const c = computePayslip(
          {
            payrollStatus: e.payrollStatus,
            basic: e.basic,
            hra: e.hra,
            medical: e.medical,
            conveyance: e.conveyance,
            special: e.special,
            pfApplicable: e.pfApplicable,
            esiMode: e.esiMode,
            ptApplicable: e.ptApplicable,
            tdsApplicable: e.tdsApplicable,
            dateOfBirth: e.dateOfBirth,
            declaration: decls.get(e.id)?.status === "approved" ? decls.get(e.id) : null,
          },
          { year: run.year, month: run.month, lopDays: lop, extras },
          ytd,
          { ...rules, pt: ptFor(e) },
        );
        if (ytd.warning && c.projectedAnnualTax > 0) warnings.push(`${e.empCode} ${e.name}: ${ytd.warning}`);
        if (decls.get(e.id)?.status === "submitted") {
          warnings.push(`${e.empCode} ${e.name}: has a tax declaration waiting for approval, so TDS uses the new regime for now. Review it under Income tax.`);
        }
        await tx.insert(payslips).values({
          runId,
          employeeId: e.id,
          empCode: e.empCode,
          name: e.name,
          designation: e.designation,
          category: e.category,
          pan: e.pan,
          uan: e.uan,
          esiNumber: e.esiNumber,
          bankAccount: e.bankAccount,
          daysInMonth: c.daysInMonth,
          lopDays: c.lopDays,
          paidDays: c.paidDays,
          basic: c.basic,
          hra: c.hra,
          medical: c.medical,
          conveyance: c.conveyance,
          special: c.special,
          incentive: c.incentive,
          reimbursement: c.reimbursement,
          recovery: c.recovery,
          extrasNote: note,
          gross: c.gross,
          pfWage: c.pfWage,
          epsWage: c.epsWage,
          edliWage: c.edliWage,
          pfEmployee: c.pfEmployee,
          pfEmployerEps: c.pfEmployerEps,
          pfEmployerEpf: c.pfEmployerEpf,
          edli: c.edli,
          pfAdmin: c.pfAdmin,
          esiWage: c.esiWage,
          esiEmployee: c.esiEmployee,
          esiEmployer: c.esiEmployer,
          pt: c.pt,
          tds: c.tds,
          taxRegime: c.taxRegime,
          totalDeductions: c.totalDeductions,
          net: c.net,
          employerCost: c.employerCost,
        });
      } catch (err) {
        errors.push(`${e.empCode} ${e.name}: ${(err as Error).message}`);
      }
    }
  });
  const notes = [...errors, ...warnings];
  await db
    .update(payrollRuns)
    .set({ warnings: notes.length ? notes.join("\n") : null })
    .where(eq(payrollRuns.id, runId));
  return { count: staff.length - errors.length, errors, warnings };
}

export async function createRun(year: number, month: number) {
  const [run] = await db
    .insert(payrollRuns)
    .values({ year, month })
    .onConflictDoNothing()
    .returning();
  if (!run) {
    const found = await db.query.payrollRuns.findFirst({
      where: and(eq(payrollRuns.year, year), eq(payrollRuns.month, month)),
    });
    return { run: found!, created: false };
  }
  try {
    await calculateRun(run.id, {}, { fromAttendance: true });
  } catch (err) {
    await db.update(payrollRuns).set({ warnings: (err as Error).message }).where(eq(payrollRuns.id, run.id));
  }
  return { run, created: true };
}

export async function finalizeRun(runId: number) {
  await db
    .update(payrollRuns)
    .set({ status: "finalized", finalizedAt: sql`now()` })
    .where(and(eq(payrollRuns.id, runId), eq(payrollRuns.status, "draft")));
}

export async function deleteDraftRun(runId: number) {
  await db
    .delete(payrollRuns)
    .where(and(eq(payrollRuns.id, runId), eq(payrollRuns.status, "draft")));
}

