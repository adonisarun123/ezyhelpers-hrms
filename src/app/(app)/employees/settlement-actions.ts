"use server";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import { settlementTotals } from "@/lib/settlement";

const money = (fd: FormData, k: string) => Math.max(0, Math.round(Number(String(fd.get(k) ?? "").replace(/[,\s₹]/g, "")) || 0));
const days = (fd: FormData, k: string) => Math.max(0, Math.round((Number(fd.get(k)) || 0) * 2) / 2);
const note = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim().slice(0, 300) || null;

/** Saves the settlement as a draft, or saves and marks it final when `finalize` is set. */
export async function saveSettlement(employeeId: number, fd: FormData) {
  const session = await requirePermission("payroll");
  const path = `/employees/${employeeId}/settlement`;
  const e = await db.query.employees.findFirst({ where: eq(schema.employees.id, employeeId) });
  if (!e || e.status !== "exited") redirect(`/employees/${employeeId}?error=${encodeURIComponent("Mark them as left before working out a final settlement.")}`);
  const existing = await db.query.finalSettlements.findFirst({ where: eq(schema.finalSettlements.employeeId, employeeId) });
  if (existing?.status === "final") redirect(`${path}?error=${encodeURIComponent("This settlement is final. Reopen it to make changes.")}`);
  const finalize = fd.get("finalize") === "1";
  const values = {
    salaryDays: days(fd, "salaryDays"), salaryAmount: money(fd, "salaryAmount"),
    leaveDays: days(fd, "leaveDays"), leaveRate: money(fd, "leaveRate"), gratuity: money(fd, "gratuity"),
    otherEarnings: money(fd, "otherEarnings"), otherEarningsNote: note(fd, "otherEarningsNote"),
    noticeDays: days(fd, "noticeDays"), noticeRate: money(fd, "noticeRate"),
    advanceRecovery: money(fd, "advanceRecovery"), otherDeductions: money(fd, "otherDeductions"),
    otherDeductionsNote: note(fd, "otherDeductionsNote"), remarks: note(fd, "remarks"),
    status: finalize ? "final" : "draft", finalizedAt: finalize ? new Date() : null,
    preparedBy: session.name || session.email, updatedAt: new Date(),
  };
  await db.insert(schema.finalSettlements).values({ employeeId, ...values })
    .onConflictDoUpdate({ target: schema.finalSettlements.employeeId, set: values });
  const t = settlementTotals(values);
  await audit(finalize ? "finalize" : "update", "final_settlement", e!.empCode,
    `${finalize ? "Finalized" : "Saved"} final settlement for ${e!.name}: net ₹${t.net.toLocaleString("en-IN")}`, values);
  revalidatePath(path);
  redirect(`${path}?ok=${encodeURIComponent(finalize ? "Settlement is final. Download the statement below." : "Draft saved")}`);
}

export async function reopenSettlement(employeeId: number) {
  await requirePermission("payroll");
  await db.update(schema.finalSettlements).set({ status: "draft", finalizedAt: null, updatedAt: new Date() })
    .where(eq(schema.finalSettlements.employeeId, employeeId));
  await audit("update", "final_settlement", employeeId, "Reopened a final settlement");
  revalidatePath(`/employees/${employeeId}/settlement`);
  redirect(`/employees/${employeeId}/settlement?ok=Reopened`);
}

/** Throws the draft away so the figures are worked out again from scratch. */
export async function resetSettlement(employeeId: number) {
  await requirePermission("payroll");
  await db.delete(schema.finalSettlements).where(eq(schema.finalSettlements.employeeId, employeeId));
  revalidatePath(`/employees/${employeeId}/settlement`);
  redirect(`/employees/${employeeId}/settlement?ok=${encodeURIComponent("Figures worked out again")}`);
}
