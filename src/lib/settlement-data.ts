import "server-only";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Employee, FinalSettlement } from "@/db/schema";
import { payrollSummaries } from "./attendance";
import { balances } from "./leave";
import { daysInMonth, monthlyGross } from "./payroll/engine";
import { periodLabel } from "./format";
import { finalMonthPay, gratuityFor, type SettlementFigures } from "./settlement";

/** Starting figures for a settlement, worked out from salary, attendance, leave and payroll. */
export async function settlementSuggestions(e: Employee) {
  const gross = monthlyGross(e);
  const perDay = Math.round(gross / 30);
  const lastDay = e.dateOfExit;
  let salaryDays = 0, salaryAmount = 0;
  let salaryHint = "No last working day is set.";
  if (lastDay) {
    const [y, m] = lastDay.split("-").map(Number);
    const period = periodLabel(y, m);
    const [slip] = await db
      .select({ status: schema.payrollRuns.status })
      .from(schema.payslips)
      .innerJoin(schema.payrollRuns, eq(schema.payslips.runId, schema.payrollRuns.id))
      .where(and(eq(schema.payslips.employeeId, e.id), eq(schema.payrollRuns.year, y), eq(schema.payrollRuns.month, m)));
    if (slip) {
      salaryHint = `Already in the ${period} payroll (${slip.status === "finalized" ? "finalized" : "draft"}), so it is not added again here.`;
    } else {
      const dim = daysInMonth(y, m);
      const lop = (await payrollSummaries([e], y, m)).summaries.get(e.id)?.lop ?? 0;
      salaryDays = Math.max(0, dim - lop);
      salaryAmount = finalMonthPay(gross, dim, salaryDays);
      salaryHint = `${salaryDays} paid day(s) in ${period} from attendance, at ₹${gross.toLocaleString("en-IN")} a month. Before PF, ESI and PT; if those apply, pay this month through payroll instead.`;
    }
  }
  const year = Number((lastDay ?? new Date().toISOString()).slice(0, 4));
  const bal = (await balances([e.id], year)).out.get(e.id) ?? [];
  const leaveLeft = bal.filter((b) => b.type.paid && b.remaining !== null && b.remaining > 0)
    .map((b) => `${b.type.code} ${b.remaining}`);
  const grat = gratuityFor(e.dateOfJoining, lastDay, e.basic);
  const figures: SettlementFigures = {
    salaryAmount, leaveDays: 0, leaveRate: perDay, gratuity: grat.amount, otherEarnings: 0,
    noticeDays: 0, noticeRate: perDay, advanceRecovery: 0, otherDeductions: 0,
  };
  return { figures, salaryDays, salaryHint, perDay, leaveLeft, gratuityHint: grat.reason };
}

export async function getSettlement(employeeId: number): Promise<FinalSettlement | undefined> {
  return db.query.finalSettlements.findFirst({ where: eq(schema.finalSettlements.employeeId, employeeId) });
}
