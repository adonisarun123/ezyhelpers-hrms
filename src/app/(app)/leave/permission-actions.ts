"use server";
import { and, eq, gte, inArray, lte, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import type { PermissionRequest } from "@/db/schema";
import { allowed, requireSession, type Session } from "@/lib/auth";
import { isIsoDate, monthBounds, weekday } from "@/lib/dates";
import { calendarContext } from "@/lib/attendance";
import { checkPermission, durationLabel, timeLabel } from "@/lib/permission-calc";
import { leaveEmails, permissionWhat } from "@/lib/mail/leave";
import type { LeaveEvent } from "@/lib/mail/leave-email";
import { deliverSoon, queueEmails } from "@/lib/mail/outbox";
import { getStatutorySettings } from "@/lib/settings";
import { isInTeam } from "@/lib/team";

function back(path: string, q: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}${q}`);
}
function err(path: string, msg: string): never {
  back(path, `error=${encodeURIComponent(msg)}`);
}

/** Pending or approved permissions of this employee in the month of `date`. */
async function usedInMonth(employeeId: number, date: string, exceptId?: number) {
  const { first, last } = monthBounds(Number(date.slice(0, 4)), Number(date.slice(5, 7)));
  const rows = await db.select({ id: schema.permissionRequests.id }).from(schema.permissionRequests).where(and(
    eq(schema.permissionRequests.employeeId, employeeId),
    inArray(schema.permissionRequests.status, ["pending", "approved"]),
    gte(schema.permissionRequests.date, first),
    lte(schema.permissionRequests.date, last),
    exceptId ? ne(schema.permissionRequests.id, exceptId) : undefined,
  ));
  return rows.length;
}

async function emailsFor(req: PermissionRequest, event: LeaveEvent, session: Session, note?: string | null) {
  const employee = await db.query.employees.findFirst({ where: eq(schema.employees.id, req.employeeId) });
  return employee ? leaveEmails({ event, employee, what: permissionWhat(req), reason: req.reason, note, session }) : [];
}

export async function applyPermission(fd: FormData) {
  const session = await requireSession();
  const admin = allowed(session, "leave") && fd.has("employeeId");
  if (!admin && !allowed(session, "self")) back("/account", "error=Your+login+is+not+linked+to+an+employee");
  const path = admin ? "/leave" : "/me/leave";
  const employeeId = admin ? Number(fd.get("employeeId")) : session.employeeId;
  if (!employeeId || !Number.isInteger(employeeId)) err(path, "Choose an employee");
  const date = fd.get("date");
  if (!isIsoDate(date)) err(path, "Choose the date");
  const start = String(fd.get("startTime") ?? "");
  const end = String(fd.get("endTime") ?? "");
  const reason = String(fd.get("reason") ?? "").trim() || null;

  const employee = await db.query.employees.findFirst({ where: eq(schema.employees.id, employeeId) });
  if (!employee) err(path, "Employee not found");
  const cal = await calendarContext(date, date);
  if (cal.weeklyOff.includes(weekday(date)) || cal.holidaysFor(employee.officeId).has(date)) {
    err(path, "That date is a holiday or weekly off, so no permission is needed");
  }
  // A full day of leave already covers the day; a half day plus a permission is fine.
  const leave = await db.select().from(schema.leaveRequests).where(and(
    eq(schema.leaveRequests.employeeId, employeeId),
    inArray(schema.leaveRequests.status, ["pending", "approved"]),
    lte(schema.leaveRequests.fromDate, date),
    gte(schema.leaveRequests.toDate, date),
  ));
  if (leave.some((l) => !l.halfDay)) err(path, "There is already a full day of leave on that date");

  const s = await getStatutorySettings();
  const check = checkPermission(start, end, { perMonth: s.permissionsPerMonth, maxMinutes: s.permissionMaxMinutes }, await usedInMonth(employeeId, date));
  if (!check.ok) err(path, check.error);

  const approveNow = admin && fd.get("approveNow") === "on";
  const emails = await leaveEmails({
    event: approveNow ? "recorded" : "requested", employee, reason, session,
    what: permissionWhat({ date, startTime: start, endTime: end, minutes: check.minutes }),
  });
  await db.transaction(async (tx) => {
    await tx.insert(schema.permissionRequests).values({
      employeeId, date, startTime: start, endTime: end, minutes: check.minutes, reason,
      status: approveNow ? "approved" : "pending",
      decidedBy: approveNow ? session.userId : null,
      decidedAt: approveNow ? new Date() : null,
    });
    await queueEmails(tx, emails);
  });
  deliverSoon();
  await audit(approveNow ? "approve" : "create", "permission", employee.empCode,
    `${approveNow ? "Recorded and approved" : "Requested"} permission for ${employee.name} on ${date}, ${timeLabel(start)} to ${timeLabel(end)} (${durationLabel(check.minutes)})`);
  revalidatePath(path);
  back(path, approveNow ? "ok=Permission+recorded+and+approved" : "ok=Permission+requested");
}

/** HR decides anyone's permission; a manager decides for their own team (from /team). */
export async function decidePermission(id: number, approve: boolean, from: "leave" | "team" = "leave", fd?: FormData) {
  const session = await requireSession();
  const path = from === "team" ? "/team" : "/leave";
  const note = String(fd?.get("note") ?? "").trim().slice(0, 500) || null;
  if (!approve && !note) back(path, "error=" + encodeURIComponent("Add a remark so they know why it was rejected"));
  const req = await db.query.permissionRequests.findFirst({ where: eq(schema.permissionRequests.id, id) });
  if (!req || req.status !== "pending") err(path, "That request is no longer pending");
  const mayDecide = allowed(session, "leave")
    || (allowed(session, "team") && req.employeeId !== session.employeeId && (await isInTeam(session.userId, req.employeeId)));
  if (!mayDecide) err(path, "You cannot decide this request");
  const emails = await emailsFor(req, approve ? "approved" : "rejected", session, note);
  const decided = await db.transaction(async (tx) => {
    const rows = await tx.update(schema.permissionRequests)
      .set({ status: approve ? "approved" : "rejected", decidedBy: session.userId, decidedAt: new Date(), decisionNote: note })
      .where(and(eq(schema.permissionRequests.id, id), eq(schema.permissionRequests.status, "pending"))).returning({ id: schema.permissionRequests.id });
    if (rows.length) await queueEmails(tx, emails);
    return rows.length > 0;
  });
  if (!decided) err(path, "That request is no longer pending");
  deliverSoon();
  await audit(approve ? "approve" : "reject", "permission", id,
    `${approve ? "Approved" : "Rejected"} permission #${id} (${req.date}, ${timeLabel(req.startTime)} to ${timeLabel(req.endTime)})`);
  revalidatePath("/leave");
  revalidatePath("/team");
  revalidatePath("/me/leave");
  back(path, approve ? "ok=Approved" : "ok=Rejected");
}

export async function cancelPermission(id: number) {
  const session = await requireSession();
  const req = await db.query.permissionRequests.findFirst({ where: eq(schema.permissionRequests.id, id) });
  if (!req) err("/me/leave", "Request not found");
  const own = req.employeeId === session.employeeId;
  const admin = allowed(session, "leave") && !own;
  const path = admin ? "/leave" : "/me/leave";
  const mayCancel = admin ? ["pending", "approved"].includes(req.status) : own && req.status === "pending";
  if (!mayCancel) err(path, "This request cannot be cancelled");
  const emails = await emailsFor(req, "cancelled", session);
  const cancelled = await db.transaction(async (tx) => {
    const rows = await tx.update(schema.permissionRequests).set({ status: "cancelled", decidedBy: session.userId, decidedAt: new Date() })
      .where(and(eq(schema.permissionRequests.id, id), eq(schema.permissionRequests.status, req.status))).returning({ id: schema.permissionRequests.id });
    if (rows.length) await queueEmails(tx, emails);
    return rows.length > 0;
  });
  if (!cancelled) err(path, "This request cannot be cancelled");
  deliverSoon();
  await audit("cancel", "permission", id, `Cancelled permission #${id} (${req.date})`);
  revalidatePath(path);
  back(path, "ok=Permission+cancelled");
}

export async function savePermissionRules(fd: FormData) {
  const session = await requireSession();
  if (!allowed(session, "settings")) err("/settings/leave-types", "Not allowed");
  const perMonth = Number(fd.get("permissionsPerMonth"));
  const maxHours = Number(fd.get("permissionMaxHours"));
  if (!Number.isInteger(perMonth) || perMonth < 0 || perMonth > 31) err("/settings/leave-types", "Permissions a month must be a whole number from 0 to 31");
  if (!Number.isFinite(maxHours) || maxHours < 0 || maxHours > 12) err("/settings/leave-types", "Longest permission must be between 0 and 12 hours");
  await getStatutorySettings(); // makes sure the settings row exists
  await db.update(schema.statutorySettings)
    .set({ permissionsPerMonth: perMonth, permissionMaxMinutes: Math.round(maxHours * 60), updatedAt: new Date() })
    .where(eq(schema.statutorySettings.id, 1));
  await audit("update", "settings", "permissions", `Permission rules: ${perMonth || "no limit"} a month, up to ${maxHours || "any"} hour(s) each`);
  revalidatePath("/settings/leave-types");
  back("/settings/leave-types", "ok=Permission+rules+saved");
}
