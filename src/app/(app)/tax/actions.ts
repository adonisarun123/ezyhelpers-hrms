"use server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { audit, changes } from "@/lib/audit";
import { allowed, requirePermission, requireSession } from "@/lib/auth";
import { isIsoDate } from "@/lib/dates";
import { fyLabel } from "@/lib/tax";

function go(path: string, q: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}${q}`);
}
const amt = (fd: FormData, k: string) => {
  const n = Math.round(Number(String(fd.get(k) ?? "").replace(/[,\s₹]/g, "")) || 0);
  if (n < 0 || n > 100_000_000) throw new Error("Amounts must be 0 or more");
  return n;
};

/** Employee (for themselves) or HR (for anyone) saves a declaration for a financial year. */
export async function saveDeclaration(employeeId: number, fy: number, fd: FormData) {
  const session = await requireSession();
  // HR editing someone else's declaration; your own always goes through the normal submit flow.
  const admin = allowed(session, "tax") && session.employeeId !== employeeId;
  if (!admin && session.employeeId !== employeeId) redirect("/me");
  const path = admin ? `/tax/declarations/${employeeId}?fy=${fy}` : `/me/tax?fy=${fy}`;
  const employee = await db.query.employees.findFirst({ where: eq(schema.employees.id, employeeId) });
  if (!employee) go(path, "error=Employee+not+found");

  let values;
  try {
    const regime = fd.get("regime") === "old" ? "old" as const : "new" as const;
    const landlordPan = String(fd.get("landlordPan") ?? "").trim().toUpperCase() || null;
    values = {
      regime,
      rentMonthly: regime === "old" ? amt(fd, "rentMonthly") : 0,
      metroCity: regime === "old" && fd.get("metroCity") === "on",
      landlordPan: regime === "old" ? landlordPan : null,
      sec80c: regime === "old" ? amt(fd, "sec80c") : 0,
      sec80d: regime === "old" ? amt(fd, "sec80d") : 0,
      homeLoanInterest: regime === "old" ? amt(fd, "homeLoanInterest") : 0,
      nps80ccd1b: regime === "old" ? amt(fd, "nps80ccd1b") : 0,
      employeeNote: String(fd.get("employeeNote") ?? "").trim().slice(0, 500) || null,
    };
    if (values.landlordPan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(values.landlordPan)) throw new Error("Landlord PAN should look like ABCDE1234F");
    // VERIFY: landlord PAN is commonly required when rent is more than ₹1 lakh a year.
    if (values.rentMonthly * 12 > 100000 && !values.landlordPan) throw new Error("Rent is more than ₹1 lakh a year, so add the landlord's PAN");
  } catch (e) {
    return go(path, `error=${encodeURIComponent((e as Error).message)}`);
  }
  const approveNow = admin && fd.get("approveNow") === "on";
  const status = approveNow ? "approved" as const : "submitted" as const;
  const prev = await db.query.taxDeclarations.findFirst({
    where: and(eq(schema.taxDeclarations.employeeId, employeeId), eq(schema.taxDeclarations.fyStart, fy)),
  });
  const row = {
    employeeId, fyStart: fy, ...values, status,
    decidedBy: approveNow ? session.userId : null, decidedAt: approveNow ? new Date() : null, hrNote: approveNow ? prev?.hrNote ?? null : null,
    updatedAt: new Date(),
  };
  await db.insert(schema.taxDeclarations).values(row)
    .onConflictDoUpdate({ target: [schema.taxDeclarations.employeeId, schema.taxDeclarations.fyStart], set: row });
  await audit(prev ? "update" : "create", "tax_declaration", employee.empCode,
    `${approveNow ? "Saved and approved" : "Submitted"} ${fyLabel(fy)} tax declaration for ${employee.name} (${values.regime} regime)`,
    changes(prev ?? {}, values, ["landlordPan"]));
  revalidatePath("/tax");
  go(path, approveNow ? "ok=Saved+and+approved.+Payroll+uses+it+from+the+next+calculation." : "ok=Submitted.+HR+will+review+it.");
}

export async function decideDeclaration(id: number, approve: boolean, fd: FormData) {
  const session = await requirePermission("tax");
  const d = await db.query.taxDeclarations.findFirst({ where: eq(schema.taxDeclarations.id, id) });
  if (!d) go("/tax", "error=Declaration+not+found");
  const hrNote = String(fd.get("hrNote") ?? "").trim().slice(0, 500) || null;
  if (!approve && !hrNote) go(`/tax/declarations/${d.employeeId}?fy=${d.fyStart}`, "error=Add+a+note+saying+what+to+fix");
  await db.update(schema.taxDeclarations)
    .set({ status: approve ? "approved" : "rejected", hrNote, decidedBy: session.userId, decidedAt: new Date() })
    .where(eq(schema.taxDeclarations.id, id));
  const e = await db.query.employees.findFirst({ where: eq(schema.employees.id, d.employeeId) });
  await audit(approve ? "approve" : "reject", "tax_declaration", e?.empCode ?? d.employeeId,
    `${approve ? "Approved" : "Sent back"} ${fyLabel(d.fyStart)} tax declaration for ${e?.name ?? "employee"}`, hrNote ? { note: hrNote } : undefined);
  revalidatePath("/tax");
  go(`/tax?fy=${d.fyStart}`, approve ? "ok=Approved.+Payroll+uses+it+from+the+next+calculation." : "ok=Sent+back+to+the+employee");
}

/** HR records the TDS challan for a month's salary (for the 24Q sheet and Form 16). */
export async function saveChallan(runId: number, fd: FormData) {
  await requirePermission("tax");
  const path = `/payroll/${runId}`;
  const bsr = String(fd.get("tdsBsrCode") ?? "").trim() || null;
  const serial = String(fd.get("tdsChallanSerial") ?? "").trim() || null;
  const date = String(fd.get("tdsDepositDate") ?? "").trim() || null;
  if (bsr && !/^\d{7}$/.test(bsr)) go(path, "error=BSR+code+should+be+7+digits#file");
  if (serial && !/^\d{1,5}$/.test(serial)) go(path, "error=Challan+serial+number+should+be+up+to+5+digits#file");
  if (date && !isIsoDate(date)) go(path, "error=Enter+a+valid+deposit+date#file");
  const before = await db.query.payrollRuns.findFirst({ where: eq(schema.payrollRuns.id, runId) });
  const values = { tdsBsrCode: bsr, tdsChallanSerial: serial, tdsDepositDate: date };
  await db.update(schema.payrollRuns).set(values).where(eq(schema.payrollRuns.id, runId));
  await audit("update", "payroll", runId, `Saved TDS challan details for payroll #${runId}`, changes(before ?? {}, values));
  revalidatePath(path);
  go(path, "ok=TDS+deposit+details+saved#file");
}
