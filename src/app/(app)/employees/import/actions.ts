"use server";
import { audit } from "@/lib/audit";
import ExcelJS from "exceljs";
import { inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/auth";
import { parseCsv, parseImport, type ImportRow } from "@/lib/employee-import";

export type PreviewState = {
  error?: string;
  fileName?: string;
  rows?: (ImportRow & { exists?: boolean })[];
  unknownHeaders?: string[];
} | null;

async function readTable(file: File): Promise<unknown[][]> {
  const buf = Buffer.from(await file.arrayBuffer());
  if (/\.csv$/i.test(file.name)) return parseCsv(buf.toString("utf8"));
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  const ws = wb.getWorksheet("Employees") ?? wb.worksheets[0];
  if (!ws) return [];
  const out: unknown[][] = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    const vals = row.values as unknown[]; // 1-based
    out.push(vals.slice(1));
  });
  return out;
}

/** Reads the uploaded file and shows what would be imported. Saves nothing. */
export async function previewImport(_prev: PreviewState, fd: FormData): Promise<PreviewState> {
  await requirePermission("employees");
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a file first." };
  if (!/\.(xlsx|csv)$/i.test(file.name)) return { error: "Upload the Excel template (.xlsx) or a .csv file." };
  if (file.size > 2_000_000) return { error: "That file is too big. Keep it under 2 MB." };
  let table: unknown[][];
  try {
    table = await readTable(file);
  } catch {
    return { error: "Could not read that file. Save it as .xlsx or .csv and try again." };
  }
  const { rows, unknownHeaders } = parseImport(table);
  if (!rows.length) return { error: "No employees found in the file. Is the first row the column headings?" };
  const codes = rows.filter((r) => r.data).map((r) => r.data!.empCode);
  const existing = codes.length
    ? new Set((await db.select({ c: schema.employees.empCode }).from(schema.employees)
        .where(inArray(schema.employees.empCode, codes))).map((r) => r.c))
    : new Set<string>();
  return {
    fileName: file.name,
    unknownHeaders,
    rows: rows.map((r) => ({ ...r, exists: !!r.data && existing.has(r.data.empCode) })),
  };
}

/** Adds the previewed employees. Codes that already exist are skipped. */
export async function confirmImport(fd: FormData) {
  await requirePermission("employees");
  let rows: ImportRow[];
  try {
    rows = JSON.parse(String(fd.get("payload") ?? "[]"));
  } catch {
    redirect("/employees/import?error=Please+upload+the+file+again");
  }
  // Re-validate on the server rather than trusting the browser.
  const { rows: checked } = parseImport([
    ["code", "name", "category", "payroll", "gross", "designation", "department", "email", "phone", "doj", "dob", "pan", "uan", "esi number", "bank account", "ifsc",
      "bank name", "gender", "father or spouse name", "address", "emergency contact name", "emergency contact number",
      "personal email", "official phone", "permanent address"],
    ...rows.filter((r) => r.data).map(({ data: d }) => [
      d!.empCode, d!.name, d!.category === "field_helper" ? "Field helper" : "Office staff",
      d!.payrollStatus === "on_payroll" ? "Yes" : "No", String(d!.basic + d!.hra + d!.medical + d!.conveyance + d!.special),
      d!.designation ?? "", d!.department ?? "", d!.email ?? "", d!.phone ?? "", d!.dateOfJoining ?? "",
      d!.dateOfBirth ?? "", d!.pan ?? "", d!.uan ?? "", d!.esiNumber ?? "", d!.bankAccount ?? "", d!.bankIfsc ?? "",
      d!.bankName ?? "", d!.gender ?? "", d!.fatherOrSpouseName ?? "", d!.address ?? "",
      d!.emergencyContactName ?? "", d!.emergencyContactPhone ?? "",
      d!.personalEmail ?? "", d!.officialPhone ?? "", d!.permanentAddress ?? "",
    ]),
  ]);
  const good = checked.filter((r) => r.data).map((r) => r.data!);
  let added = 0;
  if (good.length) {
    const res = await db.insert(schema.employees).values(good).onConflictDoNothing().returning({ id: schema.employees.id });
    added = res.length;
    if (added) await audit("import", "employee", null, `Imported ${added} employee(s) from a spreadsheet`, { codes: good.map((g) => g.empCode) });
  }
  revalidatePath("/employees");
  const skipped = good.length - added;
  redirect(`/employees?ok=${encodeURIComponent(`${added} employee${added === 1 ? "" : "s"} added${skipped ? `, ${skipped} skipped because the code already exists` : ""}.`)}`);
}
