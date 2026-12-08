import ExcelJS from "exceljs";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSession } from "@/lib/auth";
import { esicRows } from "@/lib/statutory-files";

export async function GET(_req: Request, ctx: RouteContext<"/payroll/[id]/esic">) {
  const session = await getSession();
  if (session?.role !== "hr_admin") return new Response("Not found", { status: 404 });
  const id = Number((await ctx.params).id);
  const run = Number.isInteger(id) ? await db.query.payrollRuns.findFirst({ where: eq(schema.payrollRuns.id, id) }) : null;
  if (!run) return new Response("Not found", { status: 404 });
  const slips = await db.select().from(schema.payslips).where(eq(schema.payslips.runId, id)).orderBy(asc(schema.payslips.empCode));

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Sheet1");
  ws.addRow([
    // VERIFY: match these headers to the template downloaded from the ESIC portal.
    "IP Number",
    "IP Name",
    "No of Days for which wages paid/payable during the month",
    "Total Monthly Wages",
    "Reason Code for Zero working days",
    "Last Working Day",
  ]);
  for (const r of esicRows(slips, run)) {
    const lwd = r.lastWorkingDay ? r.lastWorkingDay.split("-").reverse().join("/") : "";
    ws.addRow([r.ipNumber, r.ipName, r.days, r.wages, r.reasonCode, lwd]);
  }
  ws.getColumn(1).numFmt = "@";
  ws.columns.forEach((c) => (c.width = 22));
  const buf = await wb.xlsx.writeBuffer();
  const tag = run.status === "finalized" ? "" : "-DRAFT";
  const file = `ESIC-${run.year}-${String(run.month).padStart(2, "0")}${tag}.xlsx`;
  return new Response(Buffer.from(buf as ArrayBuffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
