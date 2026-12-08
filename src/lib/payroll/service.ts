import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Employee } from "@/db/schema";
import { monthSummaries } from "../attendance";
import { loadRules } from "../settings";
import { computePayslip, financialYearOf } from "./engine";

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
      grossPaid += missing * (e.basic + e.hra + e.special);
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

  const staff = (await db.select().from(employees)).filter((e) =>
    eligibleOn(e, run.year, run.month),
  );
  const rules = await loadRules(financialYearOf(run.year, run.month));
  const fromAttendance = opts.fromAttendance ? await monthSummaries(staff, run.year, run.month) : null;
  const fy = financialYearOf(run.year, run.month);
  const decls = new Map((await db.select().from(schema.taxDeclarations).where(eq(schema.taxDeclarations.fyStart, fy)))
    .map((d) => [d.employeeId, d]));

  const errors: string[] = [];
  const warnings: string[] = [];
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
          rules,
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

