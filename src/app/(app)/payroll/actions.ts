"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { calculateRun, createRun, deleteDraftRun, finalizeRun } from "@/lib/payroll/service";

export async function createRunAction(fd: FormData) {
  await requireAdmin();
  const [y, m] = String(fd.get("period") ?? "").split("-").map(Number);
  if (!y || !m || m < 1 || m > 12) redirect("/payroll?error=Choose+a+month");
  const { run } = await createRun(y, m);
  revalidatePath("/payroll");
  redirect(`/payroll/${run.id}`);
}

export async function recalculateAction(runId: number, fd: FormData) {
  await requireAdmin();
  const lop: Record<number, number> = {};
  for (const [k, v] of fd.entries()) {
    if (k.startsWith("lop_")) lop[Number(k.slice(4))] = Math.max(0, Math.round((Number(v) || 0) * 2) / 2);
  }
  let msg: string;
  try {
    const r = await calculateRun(runId, lop);
    msg = r.errors.length ? "error=Some+payslips+could+not+be+calculated.+See+notes+below." : "ok=Recalculated";
  } catch (e) {
    msg = `error=${encodeURIComponent((e as Error).message)}`;
  }
  revalidatePath(`/payroll/${runId}`);
  redirect(`/payroll/${runId}?${msg}`);
}

export async function finalizeAction(runId: number) {
  await requireAdmin();
  await finalizeRun(runId);
  revalidatePath(`/payroll/${runId}`);
  redirect(`/payroll/${runId}?ok=Finalized.+Payslips+are+now+locked+and+visible+to+employees.`);
}

export async function deleteRunAction(runId: number) {
  await requireAdmin();
  await deleteDraftRun(runId);
  revalidatePath("/payroll");
  redirect("/payroll?ok=Draft+run+deleted");
}

export async function loadAttendanceLopAction(runId: number) {
  await requireAdmin();
  let msg: string;
  try {
    const r = await calculateRun(runId, {}, { fromAttendance: true });
    msg = r.errors.length ? "error=Some+payslips+could+not+be+calculated.+See+notes+below." : "ok=Loss-of-pay+days+loaded+from+attendance+and+leave";
  } catch (e) {
    msg = `error=${encodeURIComponent((e as Error).message)}`;
  }
  revalidatePath(`/payroll/${runId}`);
  redirect(`/payroll/${runId}?${msg}`);
}
