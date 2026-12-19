import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { sessionWith } from "@/lib/auth";
import { renderPayslipDoc } from "@/lib/payslip-pdf";
import { serviceLength, settlementTotals } from "@/lib/settlement";

const fmtDate = (d: string | null) =>
  d ? new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "-";

/** Full and final settlement statement as a PDF. */
export async function GET(_req: Request, ctx: RouteContext<"/employees/[id]/settlement/pdf">) {
  const s = await sessionWith("payroll");
  if (!s) return new Response("Not found", { status: 404 });
  const id = Number((await ctx.params).id);
  const e = Number.isInteger(id) ? await db.query.employees.findFirst({ where: eq(schema.employees.id, id) }) : undefined;
  const f = e ? await db.query.finalSettlements.findFirst({ where: eq(schema.finalSettlements.employeeId, id) }) : undefined;
  if (!e || !f) return new Response("Not found", { status: 404 });
  const t = settlementTotals(f);
  const len = e.dateOfJoining && e.dateOfExit ? serviceLength(e.dateOfJoining, e.dateOfExit) : null;
  const pdf = await renderPayslipDoc({
    title: "FULL AND FINAL SETTLEMENT",
    period: `Last working day ${fmtDate(e.dateOfExit)}`,
    empCode: e.empCode,
    details: [
      ["Employee", e.name], ["Employee code", e.empCode],
      ["Designation", e.designation ?? "-"], ["Department", e.department ?? "-"],
      ["Date of joining", fmtDate(e.dateOfJoining)], ["Last working day", fmtDate(e.dateOfExit)],
      ["Service", len ? `${len.years} yr ${len.months} mo ${len.days} d` : "-"], ["PAN", e.pan ?? "-"],
      ["Bank account", e.bankAccount ? `XXXX${e.bankAccount.slice(-4)}` : "-"], ["Status", f.status === "final" ? "Final" : "Draft"],
    ],
    earnings: ([
      [`Salary (${f.salaryDays} days)`, f.salaryAmount],
      [`Leave encashment (${f.leaveDays} days)`, t.leaveAmount],
      ["Gratuity", f.gratuity],
      [f.otherEarningsNote ? `Other: ${f.otherEarningsNote}`.slice(0, 40) : "Other payments", f.otherEarnings],
    ] as [string, number][]).filter(([, v]) => v > 0),
    deductions: ([
      [`Notice not served (${f.noticeDays} days)`, t.noticeAmount],
      ["Advance / loan recovery", f.advanceRecovery],
      [f.otherDeductionsNote ? `Other: ${f.otherDeductionsNote}`.slice(0, 40) : "Other recoveries", f.otherDeductions],
    ] as [string, number][]).filter(([, v]) => v > 0),
    gross: t.earnings,
    grossLabel: "Total payable",
    totalDeductions: t.deductions,
    reimbursement: 0,
    net: Math.abs(t.net),
    netLabel: t.net < 0 ? "Amount the employee owes the company" : "Net settlement payable",
    employer: null,
    footnote: f.remarks ?? undefined,
    signOff: "Prepared by HR. Employee signature: ____________________   Date: ____________",
  });
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="Settlement-${e.empCode}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
