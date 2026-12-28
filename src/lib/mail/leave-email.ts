import { parseIso } from "../dates";
import { num1 } from "../format";
import { durationLabel, timeLabel } from "../permission-calc";
import { button, factsTable, page, para, type Email, type Fact } from "./layout";

/** Wording of leave and permission emails. Pure, so it can be tested. */

export type LeaveEvent = "requested" | "recorded" | "approved" | "rejected" | "cancelled";

export type LeaveMail = {
  event: LeaveEvent;
  employeeName: string;
  /** Who decided, recorded or cancelled it. */
  by?: string | null;
  note?: string | null;
  reason?: string | null;
  what:
    | { kind: "leave"; typeName: string; from: string; to: string; days: number; halfDay: boolean; halfDayPart: string | null; paid: boolean }
    | { kind: "permission"; date: string; start: string; end: string; minutes: number };
};

export const longDate = (d: string) =>
  parseIso(d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).replace(/,(?= \d{4}$)/, "");

function dates(w: LeaveMail["what"]) {
  if (w.kind === "permission") return longDate(w.date);
  return w.to === w.from ? longDate(w.from) : `${longDate(w.from)} to ${longDate(w.to)}`;
}

function facts(m: LeaveMail): Fact[] {
  const w = m.what;
  const out: Fact[] = w.kind === "leave"
    ? [
        ["Leave type", w.paid ? w.typeName : `${w.typeName} (unpaid)`],
        ["Dates", dates(w)],
        ["Length", w.halfDay ? `Half day${w.halfDayPart === "first" ? ", morning" : w.halfDayPart === "second" ? ", afternoon" : ""}` : `${num1(w.days)} working day${w.days === 1 ? "" : "s"}`],
      ]
    : [["Date", dates(w)], ["Time", `${timeLabel(w.start)} to ${timeLabel(w.end)} (${durationLabel(w.minutes)})`]];
  if (m.reason) out.push(["Reason", m.reason]);
  if (m.by) out.push([{ requested: "Requested by", recorded: "Recorded by", approved: "Approved by", rejected: "Rejected by", cancelled: "Cancelled by" }[m.event], m.by]);
  if (m.note) out.push(["Remark", m.note]);
  return out;
}

function build(title: string, subject: string, lead: string, m: LeaveMail, action: [string, string], footer: string): Email {
  const f = facts(m);
  return {
    subject,
    html: page({ title, body: para(lead) + factsTable(f) + button(...action), footer }),
    text: [title, "", lead, "", ...f.map(([k, v]) => `${k}: ${v}`), "", `${action[0]}: ${action[1]}`, "", footer].join("\n"),
  };
}

/** To the employee: what happened to their leave or permission. */
export function employeeLeaveEmail(m: LeaveMail, base: string): Email {
  const noun = m.what.kind === "leave" ? "leave" : "permission";
  const when = dates(m.what);
  const first = m.employeeName.trim().split(/\s+/)[0];
  const [title, lead] = {
    requested: [`Your ${noun} is waiting for approval`, `Hi ${first}, a ${noun} request has been entered for you. We will email you when it is decided.`],
    recorded: [`You are marked on ${noun}`, `Hi ${first}, this ${noun} has been recorded and approved for you. If it is not right, please tell HR.`],
    approved: [`Your ${noun} is approved`, `Hi ${first}, your ${noun} request has been approved.`],
    rejected: [`Your ${noun} was not approved`, `Hi ${first}, your ${noun} request was not approved.${m.note ? " Please see the remark below." : ""}`],
    cancelled: [`Your ${noun} is cancelled`, `Hi ${first}, this ${noun} has been cancelled. If you did not expect this, please talk to HR.`],
  }[m.event];
  return build(title, `${title}: ${when}`, lead, m, ["See your leave", `${base}/me/leave`], "Sent by the EzyHelpers HRMS. Please contact HR with any questions.");
}

/** To the manager or HR: someone is waiting for a decision. */
export function approverLeaveEmail(m: LeaveMail, base: string, path: "/team" | "/leave"): Email {
  const noun = m.what.kind === "leave" ? "leave" : "a permission";
  return build(`${m.employeeName} has asked for ${noun}`, `${m.employeeName} has asked for ${noun}: ${dates(m.what)}`,
    "Please approve or reject this request.", m, ["Open the request", `${base}${path}`],
    "Sent by the EzyHelpers HRMS because you can approve this request.");
}

