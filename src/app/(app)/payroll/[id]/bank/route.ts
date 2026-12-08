import ExcelJS from "exceljs";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSession } from "@/lib/auth";
import { periodLabel } from "@/lib/format";

/** Spreadsheet of take-home pay per employee, for the bank's bulk transfer upload. */
export async function GET(_req: Request, ctx: RouteContext<"/payroll/[id]/bank">) {
  const session = await getSession();
  if (session?.role !== "hr_admin") return new Response("Not found", { status: 404 });
  const id = Number((await ctx.params).id);
  const run = Number.isInteger(id) ? await db.query.payrollRuns.findFirst({ where: eq(schema.payrollRuns.id, id) }) : null;
  if (!run) return new Response("Not found", { status: 404 });
  const rows = await db
    .select({ s: schema.payslips, ifsc: schema.employees.bankIfsc })
    .from(schema.payslips)
    .innerJoin(schema.employees, eq(schema.employees.id, schema.payslips.employeeId))
    .where(eq(schema.payslips.runId, id))
    .orderBy(asc(schema.payslips.empCode));

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Salary transfer");
  ws.addRow(["Employee code", "Name", "Bank account number", "IFSC", "Amount (Rs.)", "Narration"]).font = { bold: true };
  const narration = `Salary ${periodLabel(run.year, run.month)}`;
  let total = 0;
  for (const { s, ifsc } of rows) {
    ws.addRow([s.empCode, s.name, s.bankAccount ?? "", ifsc ?? "", s.net, narration]);
    total += s.net;
  }
  ws.addRow([]);
  ws.addRow(["", "Total", "", "", total]).font = { bold: true };
  ws.getColumn(3).numFmt = "@";
  ws.columns.forEach((c, i) => (c.width = [14, 28, 22, 14, 14, 24][i]));
  const buf = await wb.xlsx.writeBuffer();
  const tag = run.status === "finalized" ? "" : "-DRAFT";
  const file = `Salary-transfer-${run.year}-${String(run.month).padStart(2, "0")}${tag}.xlsx`;
  return new Response(Buffer.from(buf as ArrayBuffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
