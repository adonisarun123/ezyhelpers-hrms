"use server";
import { audit } from "@/lib/audit";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import type { LeaveRequest } from "@/db/schema";
import { allowed, requireSession, type Session } from "@/lib/auth";
import { isInTeam } from "@/lib/team";
import { leaveDays } from "@/lib/attendance-calc";
import { calendarContext } from "@/lib/attendance";
import { isIsoDate } from "@/lib/dates";
import { balances, overlapping } from "@/lib/leave";
import { leaveEmails, leaveWhat } from "@/lib/mail/leave";
import type { LeaveEvent } from "@/lib/mail/leave-email";
import { deliverSoon, queueEmails } from "@/lib/mail/outbox";

function back(path: string, q: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}${q}`);
}

async function emailsFor(req: LeaveRequest, event: LeaveEvent, session: Session, note?: string | null) {
  const [employee, type] = await Promise.all([
    db.query.employees.findFirst({ where: eq(schema.employees.id, req.employeeId) }),
    db.query.leaveTypes.findFirst({ where: eq(schema.leaveTypes.id, req.leaveTypeId) }),
  ]);
  return employee && type ? leaveEmails({ event, employee, what: leaveWhat(req, type), reason: req.reason, note, session }) : [];
}

export async function applyLeave(fd: FormData) {
  const session = await requireSession();
  // The HR form on /leave sends employeeId; the self-service form does not.
  const admin = allowed(session, "leave") && fd.has("employeeId");
  if (!admin && !allowed(session, "self")) back("/account", "error=Your+login+is+not+linked+to+an+employee");
  const path = admin ? "/leave" : "/me/leave";
  const employeeId = admin ? Number(fd.get("employeeId")) : session.employeeId;
  if (!employeeId || !Number.isInteger(employeeId)) back(path, "error=Choose+an+employee");
  const leaveTypeId = Number(fd.get("leaveTypeId"));
  const from = fd.get("fromDate");
  // "length" is full / first (morning half) / second (afternoon half).
  const length = String(fd.get("length") ?? (fd.get("halfDay") === "on" ? "first" : "full"));
  const halfDay = length === "first" || length === "second";
  const halfDayPart = halfDay ? length : null;
  const to = halfDay ? from : fd.get("toDate") || from;
  const reason = String(fd.get("reason") ?? "").trim() || null;
  if (!isIsoDate(from) || !isIsoDate(to) || to < from) back(path, "error=Check+the+dates");
  if (from.slice(0, 4) !== to.slice(0, 4)) back(path, "error=Split+leave+that+crosses+into+a+new+year+into+two+requests");

  const type = await db.query.leaveTypes.findFirst({ where: eq(schema.leaveTypes.id, leaveTypeId) });
  if (!type || !type.active) back(path, "error=Choose+a+leave+type");
  const employee = await db.query.employees.findFirst({ where: eq(schema.employees.id, employeeId) });
  if (!employee) back(path, "error=Employee+not+found");

  const cal = await calendarContext(from, to);
  const days = leaveDays(from, to, halfDay, cal.weeklyOff, cal.holidaysFor(employee!.officeId));
  if (!(days > 0)) back(path, "error=Those+dates+are+all+holidays+or+weekly+offs");
  if ((await overlapping(employeeId, from, to)).length) back(path, "error=There+is+already+leave+on+some+of+those+dates");

  if (type.paid && type.annualQuota > 0) {
    const { out } = await balances([employeeId], Number(from.slice(0, 4)));
    const b = out.get(employeeId)?.find((x) => x.type.id === type.id);
    if (b && b.remaining !== null && days > b.remaining) {
      back(path, `error=${encodeURIComponent(`Only ${b.remaining} day(s) of ${type.name} left this year. Use Leave Without Pay for the rest.`)}`);
    }
  }

  const approveNow = admin && fd.get("approveNow") === "on";
  const emails = await leaveEmails({
    event: approveNow ? "recorded" : "requested", employee, reason, session,
    what: leaveWhat({ fromDate: from, toDate: to, days, halfDay, halfDayPart }, type),
  });
  await db.transaction(async (tx) => {
    await tx.insert(schema.leaveRequests).values({
      employeeId, leaveTypeId, fromDate: from, toDate: to, halfDay, halfDayPart, days, reason,
      status: approveNow ? "approved" : "pending",
      decidedBy: approveNow ? session.userId : null,
      decidedAt: approveNow ? new Date() : null,
    });
    await queueEmails(tx, emails);
  });
  deliverSoon();
  await audit(approveNow ? "approve" : "create", "leave", employee.empCode,
    `${approveNow ? "Recorded and approved" : "Requested"} ${halfDay ? `half a day (${halfDayPart === "first" ? "morning" : "afternoon"})` : `${days} day(s)`} of ${type.name} for ${employee.name} (${from} to ${to})`);
  revalidatePath(path);
  back(path, approveNow ? "ok=Leave+recorded+and+approved" : "ok=Leave+requested");
}

/** HR approves anyone's leave; a manager approves leave for their own team (from /team). */
export async function decideLeave(id: number, approve: boolean, from: "leave" | "team" = "leave", fd?: FormData) {
  const session = await requireSession();
  const path = from === "team" ? "/team" : "/leave";
  const note = String(fd?.get("note") ?? "").trim().slice(0, 500) || null;
  if (!approve && !note) back(path, "error=" + encodeURIComponent("Add a remark so they know why it was rejected"));
  const req = await db.query.leaveRequests.findFirst({ where: eq(schema.leaveRequests.id, id) });
  if (!req || req.status !== "pending") back(path, "error=That+request+is+no+longer+pending");
  const mayDecide = allowed(session, "leave")
    || (allowed(session, "team") && req.employeeId !== session.employeeId && (await isInTeam(session.userId, req.employeeId)));
  if (!mayDecide) back(path, "error=You+cannot+decide+this+request");
  if (approve && (await overlapping(req.employeeId, req.fromDate, req.toDate, req.id)).some((r) => r.status === "approved")) {
    back(path, "error=It+overlaps+leave+that+is+already+approved");
  }
  const emails = await emailsFor(req, approve ? "approved" : "rejected", session, note);
  const decided = await db.transaction(async (tx) => {
    const rows = await tx.update(schema.leaveRequests)
      .set({ status: approve ? "approved" : "rejected", decidedBy: session.userId, decidedAt: new Date(), decisionNote: note })
      .where(and(eq(schema.leaveRequests.id, id), eq(schema.leaveRequests.status, "pending"))).returning({ id: schema.leaveRequests.id });
    if (rows.length) await queueEmails(tx, emails);
    return rows.length > 0;
  });
  if (!decided) back(path, "error=That+request+is+no+longer+pending");
  deliverSoon();
  await audit(approve ? "approve" : "reject", "leave", id, `${approve ? "Approved" : "Rejected"} leave request #${id} (${req.fromDate} to ${req.toDate})`);
  revalidatePath("/leave");
  revalidatePath("/team");
  revalidatePath("/me/leave");
  back(path, approve ? "ok=Approved" : "ok=Rejected");
}

export async function cancelLeave(id: number) {
  const session = await requireSession();
  const req = await db.query.leaveRequests.findFirst({ where: eq(schema.leaveRequests.id, id) });
  if (!req) back("/me/leave", "error=Request+not+found");
  const own = req.employeeId === session.employeeId;
  const admin = allowed(session, "leave") && !own;
  const path = admin ? "/leave" : "/me/leave";
  const mayCancel = admin ? ["pending", "approved"].includes(req.status) : own && req.status === "pending";
  if (!mayCancel) back(path, "error=This+request+cannot+be+cancelled");
  const emails = await emailsFor(req, "cancelled", session);
  const cancelled = await db.transaction(async (tx) => {
    const rows = await tx.update(schema.leaveRequests).set({ status: "cancelled", decidedBy: session.userId, decidedAt: new Date() })
      .where(and(eq(schema.leaveRequests.id, id), eq(schema.leaveRequests.status, req.status))).returning({ id: schema.leaveRequests.id });
    if (rows.length) await queueEmails(tx, emails);
    return rows.length > 0;
  });
  if (!cancelled) back(path, "error=This+request+cannot+be+cancelled");
  deliverSoon();
  await audit("cancel", "leave", id, `Cancelled leave request #${id} (${req.fromDate} to ${req.toDate})`);
  revalidatePath(path);
  back(path, "ok=Leave+cancelled");
}
