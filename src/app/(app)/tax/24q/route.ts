import ExcelJS from "exceljs";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSession } from "@/lib/auth";
import { MONTHS } from "@/lib/format";
import { getStatutorySettings } from "@/lib/settings";
import { form16For, fyLabel, fyMonths } from "@/lib/tax";

const isoToIn = (d: string | null) => (d ? d.split("-").reverse().join("/") : "");
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);

/** Working sheet for the quarterly 24Q return. Not an upload file. */
export async function GET(req: Request) {
  const session = await getSession();
  if (session?.role !== "hr_admin") return new Response("Not found", { status: 404 });
  const url = new URL(req.url);
  const fy = Number(url.searchParams.get("fy")), q = Number(url.searchParams.get("q"));
  if (!Number.isInteger(fy) || fy < 2020 || fy > 2100 || ![1, 2, 3, 4].includes(q)) return new Response("Bad request", { status: 400 });
  const months = fyMonths(fy).slice((q - 1) * 3, q * 3);
  const s = await getStatutorySettings();

  const runs = (await db.select().from(schema.payrollRuns).where(eq(schema.payrollRuns.status, "finalized")))
    .filter((r) => months.some((m) => m.year === r.year && m.month === r.month));
  const slips = runs.length
    ? await db.select().from(schema.payslips).where(inArray(schema.payslips.runId, runs.map((r) => r.id))).orderBy(asc(schema.payslips.empCode))
    : [];

  const wb = new ExcelJS.Workbook();
  const head = (ws: ExcelJS.Worksheet, cols: [string, number][]) => {
    ws.columns = cols.map(([header, width]) => ({ header, width }));
    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: "frozen", ySplit: 1 }];
  };

  const readme = wb.addWorksheet("Read me");
  readme.getColumn(1).width = 120;
  [
    `24Q working sheet · ${fyLabel(fy)} · Quarter ${q} (${MONTHS[months[0].month - 1]} to ${MONTHS[months[2].month - 1]} ${months[2].year})`,
    `Employer: ${s.employerName ?? "(add in Settings)"} · TAN: ${s.employerTan ?? "(add in Settings)"}`,
    "",
    "This is a working sheet to help prepare Form 24Q in the Return Preparation Utility (RPU). It is NOT an upload file and has not been validated with the FVU.",
    "Check every figure with your CA. Salary payment dates default to the last day of the month; change them to the actual dates.",
    "Only finalized payroll months are included. Months without challan details show blank challan columns: add them on the payroll page.",
  ].forEach((t) => readme.addRow([t]));
  readme.getRow(1).font = { bold: true, size: 12 };

  const ch = wb.addWorksheet("Challans");
  head(ch, [["Month", 16], ["TDS (Rs.)", 14], ["BSR code", 12], ["Date of deposit", 16], ["Challan serial no.", 18], ["Interest", 10], ["Fee", 10]]);
  for (const m of months) {
    const r = runs.find((x) => x.year === m.year && x.month === m.month);
    const tds = r ? slips.filter((p) => p.runId === r.id).reduce((a, p) => a + p.tds, 0) : 0;
    ch.addRow([`${MONTHS[m.month - 1]} ${m.year}`, r ? tds : "No finalized payroll", r?.tdsBsrCode ?? "", isoToIn(r?.tdsDepositDate ?? null), r?.tdsChallanSerial ?? "", "", ""]);
  }

  const dd = wb.addWorksheet("Deductees (Annexure I)");
  head(dd, [["Employee code", 14], ["PAN", 13], ["Name", 28], ["Section", 9], ["Month", 14], ["Date of payment", 16], ["Amount paid (Rs.)", 16],
    ["TDS deducted (Rs.)", 16], ["Date of deduction", 16], ["BSR code", 11], ["Challan serial", 14], ["Date of deposit", 16], ["Opted out of 115BAC (old regime)", 18]]);
  for (const p of slips) {
    const r = runs.find((x) => x.id === p.runId)!;
    const paid = isoToIn(lastDay(r.year, r.month));
    dd.addRow([p.empCode, p.pan ?? "PANNOTAVBL", p.name, "192", `${MONTHS[r.month - 1]} ${r.year}`, paid, p.gross, p.tds, p.tds ? paid : "",
      r.tdsBsrCode ?? "", r.tdsChallanSerial ?? "", isoToIn(r.tdsDepositDate), p.taxRegime === "old" ? "Yes" : "No"]);
  }

  if (q === 4) {
    const an = wb.addWorksheet("Salary details (Annexure II)");
    head(an, [["Employee code", 14], ["PAN", 13], ["Name", 28], ["From", 12], ["To", 12], ["Old regime", 10], ["Gross salary 17(1)", 16],
      ["Exempt u/s 10", 14], ["Standard deduction", 16], ["Tax on employment", 16], ["Income from salary", 16], ["House property loss", 16],
      ["80C", 12], ["80CCD(1B)", 12], ["80D", 12], ["Total taxable income", 18], ["Tax on income", 14], ["Rebate 87A", 12], ["Cess", 10],
      ["Tax payable", 12], ["TDS deducted", 12], ["Shortfall (+) / excess (-)", 18]]);
    const ids = [...new Set((await db.select({ id: schema.payslips.employeeId }).from(schema.payslips)
      .innerJoin(schema.payrollRuns, eq(schema.payslips.runId, schema.payrollRuns.id))
      .where(and(eq(schema.payrollRuns.status, "finalized")))).map((r) => r.id))];
    for (const id of ids) {
      const f = await form16For(id, fy);
      if (!f || (!f.months.length && !f.openingGross)) continue;
      const w = f.working;
      an.addRow([f.employee.empCode, f.employee.pan ?? "PANNOTAVBL", f.employee.name, isoToIn(f.periodFrom), isoToIn(f.periodTo),
        w?.regime === "old" ? "Yes" : "No", w?.gross ?? "", w?.hraExemption ?? "", w?.standardDeduction ?? "", w?.professionalTax ?? "",
        w?.incomeFromSalary ?? "", w?.homeLoanInterest ?? "", w?.sec80c ?? "", w?.sec80ccd1b ?? "", w?.sec80d ?? "", w?.taxableIncome ?? f.error ?? "",
        w?.taxBeforeRebate ?? "", w?.rebate ?? "", w?.cess ?? "", w?.tax ?? "", f.tdsDeducted, w ? w.tax - f.tdsDeducted : ""]);
    }
  }

  const buf = await wb.xlsx.writeBuffer();
  return new Response(Buffer.from(buf as ArrayBuffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="24Q-working-FY${fy}-${String(fy + 1).slice(2)}-Q${q}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
