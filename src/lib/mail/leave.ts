import "server-only";
import { and, arrayContains, eq, or } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Employee, LeaveRequest, LeaveType, PermissionRequest } from "@/db/schema";
import type { Session } from "@/lib/auth";
import { linkBase } from "@/lib/links";
import { approvers } from "@/lib/team";
import { approverLeaveEmail, employeeLeaveEmail, type LeaveEvent, type LeaveMail } from "./leave-email";
import { getEmailSettings, type NewEmail } from "./outbox";
import { addressOf } from "./rules";

export const leaveWhat = (r: Pick<LeaveRequest, "fromDate" | "toDate" | "days" | "halfDay" | "halfDayPart">, t: Pick<LeaveType, "name" | "paid">): LeaveMail["what"] =>
  ({ kind: "leave", typeName: t.name, paid: t.paid, from: r.fromDate, to: r.toDate, days: r.days, halfDay: r.halfDay, halfDayPart: r.halfDayPart });

export const permissionWhat = (r: Pick<PermissionRequest, "date" | "startTime" | "endTime" | "minutes">): LeaveMail["what"] =>
  ({ kind: "permission", date: r.date, start: r.startTime, end: r.endTime, minutes: r.minutes });

/** HR logins, or Admins while nobody has the HR role. */
async function hrUsers() {
  const rows = await db.select({ userId: schema.users.id, email: schema.users.email, name: schema.users.name, roles: schema.users.roles })
    .from(schema.users)
    .where(and(eq(schema.users.active, true), or(arrayContains(schema.users.roles, ["hr"]), arrayContains(schema.users.roles, ["admin"]))));
  const hr = rows.filter((r) => r.roles.includes("hr"));
  return hr.length ? hr : rows;
}

/**
 * The emails one leave or permission change calls for. The employee hears
 * about everything except what they just did themselves; the manager and HR
 * hear when staff ask for something they need to decide.
 */
export async function leaveEmails(o: {
  event: LeaveEvent;
  employee: Pick<Employee, "id" | "name" | "email" | "personalEmail">;
  what: LeaveMail["what"];
  reason?: string | null;
  note?: string | null;
  session: Session;
}): Promise<NewEmail[]> {
  const s = await getEmailSettings();
  const byThemselves = o.session.employeeId === o.employee.id;
  const kind = o.what.kind;
  const base = await linkBase();
  const mail: LeaveMail = {
    event: o.event, employeeName: o.employee.name, what: o.what, reason: o.reason, note: o.note,
    by: byThemselves ? null : o.session.name ?? o.session.email,
  };
  const out: NewEmail[] = [];
  if (s.leaveToEmployee && !byThemselves) {
    out.push({ kind, to: addressOf(o.employee), toName: o.employee.name, employeeId: o.employee.id, ...employeeLeaveEmail(mail, base) });
  }
  if (s.leaveToApprovers && o.event === "requested" && byThemselves) {
    const seen = new Set<number>([o.session.userId]);
    const [managers, hr] = await Promise.all([approvers(o.employee.id), hrUsers()]);
    for (const [people, path] of [[hr, "/leave"], [managers, "/team"]] as const) {
      for (const p of people) {
        if (seen.has(p.userId)) continue;
        seen.add(p.userId);
        out.push({ kind, to: p.email, toName: p.name, ...approverLeaveEmail(mail, base, path) });
      }
    }
  }
  return out;
}
