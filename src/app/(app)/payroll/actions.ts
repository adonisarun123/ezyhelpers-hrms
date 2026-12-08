"use server";
import { audit } from "@/lib/audit";
import { periodLabel } from "@/lib/format";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { calculateRun, createRun, deleteDraftRun, finalizeRun, type MonthInput } from "@/lib/payroll/service";

export async function createRunAction(fd: FormData) {
  await requirePermission("payroll");
  const [y, m] = String(fd.get("period") ?? "").split("-").map(Number);
  if (!y || !m || m < 1 || m > 12) redirect("/payroll?error=Choose+a+month");
  const { run, created } = await createRun(y, m);
  if (created) await audit("create", "payroll", run.id, `Started payroll for ${periodLabel(y, m)}`);
  revalidatePath("/payroll");
  redirect(`/payroll/${run.id}`);
}

const money = (v: FormDataEntryValue) => Math.max(0, Math.round(Number(String(v).replace(/[,\s₹]/g, "")) || 0));

/** Saves what HR entered for the month (unpaid days and one-off amounts) and recalculates. */
export async function recalculateAction(runId: number, fd: FormData) {
  await requirePermission("payroll");
  const inputs: Record<number, MonthInput> = {};
  const at = (id: number) => (inputs[id] ??= {});
  for (const [k, v] of fd.entries()) {
    const [kind, raw] = k.split("_");
    const id = Number(raw);
    if (!Number.isInteger(id)) continue;
    if (kind === "lop") at(id).lop = Math.max(0, Math.round((Number(v) || 0) * 2) / 2);
    else if (kind === "inc") at(id).incentive = money(v);
    else if (kind === "rei") at(id).reimbursement = money(v);
    else if (kind === "rec") at(id).recovery = money(v);
    else if (kind === "note") at(id).note = String(v).trim().slice(0, 200);
  }
  let msg: string;
  try {
    const r = await calculateRun(runId, inputs);
    const extras = Object.entries(inputs).filter(([, v]) => v.incentive || v.reimbursement || v.recovery);
    await audit("update", "payroll", runId, `Saved monthly changes and recalculated payroll #${runId}`, { inputs: Object.fromEntries(extras) });
    msg = r.errors.length ? "error=Some+payslips+could+not+be+calculated.+See+the+notes+below." : "ok=Saved.+Payslips+are+updated.";
  } catch (e) {
    msg = `error=${encodeURIComponent((e as Error).message)}`;
  }
  revalidatePath(`/payroll/${runId}`);
  redirect(`/payroll/${runId}?${msg}#review`);
}

export async function finalizeAction(runId: number) {
  await requirePermission("payroll");
  await finalizeRun(runId);
  await audit("finalize", "payroll", runId, `Finalized payroll #${runId}`);
  revalidatePath(`/payroll/${runId}`);
  redirect(`/payroll/${runId}?ok=Finalized.+Payslips+are+now+locked+and+visible+to+employees.`);
}

export async function deleteRunAction(runId: number) {
  await requirePermission("payroll");
  await deleteDraftRun(runId);
  await audit("delete", "payroll", runId, `Deleted draft payroll #${runId}`);
  revalidatePath("/payroll");
  redirect("/payroll?ok=Draft+run+deleted");
}

export async function loadAttendanceLopAction(runId: number) {
  await requirePermission("payroll");
  let msg: string;
  try {
    const r = await calculateRun(runId, {}, { fromAttendance: true });
    await audit("update", "payroll", runId, `Reloaded unpaid days from attendance for payroll #${runId}`);
    msg = r.errors.length ? "error=Some+payslips+could+not+be+calculated.+See+notes+below." : "ok=Unpaid+days+reloaded+from+attendance+and+leave";
  } catch (e) {
    msg = `error=${encodeURIComponent((e as Error).message)}`;
  }
  revalidatePath(`/payroll/${runId}`);
  redirect(`/payroll/${runId}?${msg}`);
}
