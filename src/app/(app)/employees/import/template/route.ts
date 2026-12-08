import ExcelJS from "exceljs";
import { getSession } from "@/lib/auth";
import { IMPORT_COLUMNS, IMPORT_EXAMPLE } from "@/lib/employee-import";

/** Blank spreadsheet for adding many employees at once. */
export async function GET() {
  const session = await getSession();
  if (session?.role !== "hr_admin") return new Response("Not found", { status: 404 });
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Employees");
  const head = ws.addRow([...IMPORT_COLUMNS]);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F766E" } };
  const ex = ws.addRow(IMPORT_EXAMPLE);
  ex.font = { italic: true, color: { argb: "FF64748B" } };
  ws.columns.forEach((c, i) => {
    c.width = Math.max(14, IMPORT_COLUMNS[i].length + 4);
    if (i !== 4) c.numFmt = "@"; // keep account numbers, phones and codes as typed
  });
  ws.views = [{ state: "frozen", ySplit: 1 }];
  for (let r = 2; r <= 500; r++) {
    ws.getCell(r, 3).dataValidation = { type: "list", allowBlank: true, formulae: ['"Office staff,Field helper"'] };
    ws.getCell(r, 4).dataValidation = { type: "list", allowBlank: true, formulae: ['"Yes,No"'] };
    ws.getCell(r, 18).dataValidation = { type: "list", allowBlank: true, formulae: ['"Female,Male,Other"'] };
  }

  const help = wb.addWorksheet("How to fill");
  help.getColumn(1).width = 110;
  [
    "One employee per row on the Employees sheet. Replace or delete the grey example row.",
    "Columns marked * are required. Leave anything you don't have yet blank and add it later on the employee page.",
    "Staff category: Office staff or Field helper.",
    "On payroll: Yes if they get a salary slip from the company, No if they are paid another way (they never get a payslip).",
    "Monthly gross salary: full monthly salary in rupees, numbers only. It is split into Basic 50%, HRA 40% of Basic and Special allowance; you can change the split later.",
    "Dates: DD-MM-YYYY, for example 01-04-2025.",
    "PF, ESI, professional tax and income tax are switched on by default; change them on the employee page if needed.",
    "Employees whose code already exists are skipped, so you can upload the same file again safely.",
  ].forEach((t) => help.addRow([t]));

  const buf = await wb.xlsx.writeBuffer();
  return new Response(Buffer.from(buf as ArrayBuffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="EzyHelpers-employee-import.xlsx"',
      "Cache-Control": "private, no-store",
    },
  });
}
