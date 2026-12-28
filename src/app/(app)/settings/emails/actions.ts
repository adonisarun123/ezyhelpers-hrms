"use server";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import { deliverDue, getEmailSettings, queueEmails, requeue } from "@/lib/mail/outbox";
import { addressOf, cannotSend, isEmail } from "@/lib/mail/rules";
import { isReportKind } from "@/lib/reports/build";
import { reportEmail } from "@/lib/reports/service";

const PATH = "/settings/emails";
function back(kind: "ok" | "error", msg: string): never {
  revalidatePath(PATH);
  redirect(`${PATH}?${kind}=${encodeURIComponent(msg)}`);
}

export async function saveEmailSettings(fd: FormData) {
  await requirePermission("settings");
  const reportHour = Number(fd.get("reportHour")), weeklyDay = Number(fd.get("weeklyDay"));
  if (!Number.isInteger(reportHour) || reportHour < 0 || reportHour > 23) back("error", "Choose the time reports go out");
  if (!Number.isInteger(weeklyDay) || weeklyDay < 0 || weeklyDay > 6) back("error", "Choose the day for the weekly report");
  await getEmailSettings(); // makes sure the row exists
  const values = { leaveToEmployee: fd.get("leaveToEmployee") === "on", leaveToApprovers: fd.get("leaveToApprovers") === "on", reportHour, weeklyDay };
  await db.update(schema.emailSettings).set({ ...values, updatedAt: new Date() }).where(eq(schema.emailSettings.id, 1));
  await audit("update", "settings", "emails", "Changed which emails go out and when", values);
  back("ok", "Saved");
}

export async function saveRecipient(id: number | null, fd: FormData) {
  await requirePermission("settings");
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const name = String(fd.get("name") ?? "").trim().slice(0, 100) || null;
  if (!isEmail(email)) back("error", "Enter a valid email address");
  const values = { email, name, daily: fd.get("daily") === "on", weekly: fd.get("weekly") === "on", monthly: fd.get("monthly") === "on" };
  const same = await db.query.reportRecipients.findFirst({ where: eq(schema.reportRecipients.email, email) });
  if (same && same.id !== id) back("error", `${email} is already on the list`);
  if (id) await db.update(schema.reportRecipients).set(values).where(eq(schema.reportRecipients.id, id));
  else await db.insert(schema.reportRecipients).values(values).onConflictDoNothing();
  const which = (["daily", "weekly", "monthly"] as const).filter((k) => values[k]).join(", ") || "none";
  await audit(id ? "update" : "create", "settings", "report recipients", `Attendance reports for ${email}: ${which}`);
  back("ok", "Report list saved");
}

export async function removeRecipient(id: number) {
  await requirePermission("settings");
  const [row] = await db.delete(schema.reportRecipients).where(eq(schema.reportRecipients.id, id)).returning();
  if (row) await audit("delete", "settings", "report recipients", `Stopped attendance reports for ${row.email}`);
  back("ok", "Removed from the report list");
}

/** Sends one report, now, only to the person who pressed the button. */
export async function sendMeReport(kind: string) {
  const session = await requirePermission("settings");
  if (!isReportKind(kind)) back("error", "Unknown report");
  const blocked = cannotSend(process.env);
  if (blocked) back("error", blocked);
  const [id] = await queueEmails(db, [{ kind: "test", to: session.email, toName: session.name, ...(await reportEmail(kind)) }]);
  await deliverDue();
  const row = await db.query.emailOutbox.findFirst({ where: eq(schema.emailOutbox.id, id) });
  if (row?.status === "sent") back("ok", `Sent to ${session.email}`);
  back("error", row?.problem ?? "It is still waiting to be sent. Check the list below in a minute.");
}

export async function sendAgain(id: number) {
  await requirePermission("settings");
  const row = await db.query.emailOutbox.findFirst({ where: eq(schema.emailOutbox.id, id) });
  if (!row) back("error", "Email not found");
  const employee = row.employeeId ? await db.query.employees.findFirst({ where: eq(schema.employees.id, row.employeeId) }) : null;
  const problem = await requeue(id, employee ? addressOf(employee) : row.toEmail);
  if (problem) back("error", problem);
  await audit("send_again", "email", id, `Sent again: ${row.subject}`);
  await deliverDue();
  back("ok", "Sending again. The list below shows whether it went out.");
}
