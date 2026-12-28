import { parseIso } from "../dates";
import { MONTHS, num1 } from "../format";
import { button, dataTable, heading, list, page, para, type Email } from "../mail/layout";
import type { Report } from "./build";

const date = (d: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) =>
  parseIso(d).toLocaleDateString("en-IN", { ...opts, timeZone: "UTC" });
const plural = (n: number, one: string, many = `${one}s`) => `${num1(n)} ${n === 1 ? one : many}`;

/** Collects the email as HTML and plain text together, so the two never differ. */
function writer() {
  const html: string[] = [], text: string[] = [];
  return {
    html, text,
    para(s: string) { html.push(para(s)); text.push(s, ""); },
    section(title: string, items: string[], empty?: string) {
      if (!items.length && !empty) return;
      html.push(heading(items.length ? `${title} (${items.length})` : title), items.length ? list(items) : para(empty!));
      text.push(title, ...(items.length ? items.map((i) => `- ${i}`) : [empty!]), "");
    },
    table(title: string, head: string[], rows: (string | number)[][]) {
      html.push(heading(title), dataTable(head, rows));
      text.push(title, head.join(" | "), ...rows.map((r) => r.join(" | ")), "");
    },
  };
}

export function reportTitle(r: Pick<Report, "kind" | "from" | "to">) {
  if (r.kind === "daily") return `Attendance for ${date(r.to, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}`;
  if (r.kind === "weekly") return `Weekly attendance, ${date(r.from, { day: "numeric", month: "short" })} to ${date(r.to, { day: "numeric", month: "short", year: "numeric" })}`;
  const [y, m] = r.to.split("-").map(Number);
  return `Monthly attendance, ${MONTHS[m - 1]} ${y}`;
}

export function renderReport(r: Report, base: string): Email {
  const w = writer();
  const title = reportTitle(r);

  if (r.kind === "daily") {
    const d = r.days[0];
    const working = d.present + d.absent + d.halfDay + d.leave;
    if (d.off) w.para("No attendance was expected on this day.");
    else {
      w.para(`${d.present} of ${working} present for the full day. ${d.absent} absent, ${d.halfDay} on a half day, ${d.leave} on leave.`);
      if (r.unmarked) w.para(`${plural(r.unmarked, "person is", "people are")} not marked yet and counted as present.`);
      w.section("Absent", r.absent, "Nobody.");
      w.section("Half day", r.halfDay);
      w.section("On leave", r.onLeave, "Nobody.");
      w.section("Permission for a few hours", r.permissions);
    }
  } else {
    const sum = (f: (p: Report["people"][number]) => number) => r.people.reduce((a, p) => a + f(p), 0);
    const working = r.days.filter((d) => !d.off).length;
    w.para(`${plural(working, "working day")}, ${plural(r.people.length, "person", "people")}. ${plural(sum((p) => p.summary.absent), "day")} absent, ${plural(sum((p) => p.summary.halfDays), "half day")}, ${plural(sum((p) => p.summary.paidLeave + p.summary.unpaidLeave), "day")} of leave.`);
    if (r.unmarked) w.para(`${plural(r.unmarked, "attendance entry was", "attendance entries were")} never marked and counted as present.`);
    if (r.kind === "weekly") {
      w.table("Day by day", ["Day", "Present", "Absent", "Half day", "On leave"],
        r.days.map((d) => d.off ? [date(d.date), "Off", "", "", ""] : [date(d.date), d.present, d.absent, d.halfDay, d.leave]));
    }
    const rows = r.kind === "monthly" ? r.people
      : r.people.filter((p) => p.summary.absent || p.summary.halfDays || p.summary.paidLeave || p.summary.unpaidLeave);
    if (rows.length) {
      w.table(r.kind === "monthly" ? "Everyone" : "Who was away", ["Name", "Present", "Absent", "Half days", "Paid leave", "Unpaid leave", "Loss of pay"],
        rows.map((p) => [`${p.name} (${p.empCode})`, ...[p.summary.present, p.summary.absent, p.summary.halfDays, p.summary.paidLeave, p.summary.unpaidLeave, p.unpaid].map(num1)]));
    } else w.para("Nobody was absent or on leave.");
    if (r.payPeriodNote) w.para(r.payPeriodNote);
  }

  w.section("Joined", r.joined);
  w.section("Left", r.left);
  if (r.waiting) w.para(`${plural(r.waiting, "leave or permission request is", "leave or permission requests are")} waiting for a decision.`);
  w.section("Coming up", r.comingUp.map((c) => `${date(c.date)}: ${c.what}`), "Nothing in the next few days.");

  const footer = "Sent by the EzyHelpers HRMS. HR can change who gets this under Settings, Emails and reports.";
  const link = r.kind === "monthly" ? `${base}/attendance/month?month=${r.to.slice(0, 7)}` : `${base}/attendance?date=${r.to}`;
  return {
    subject: r.kind === "daily" && !r.days[0].off ? `${title}: ${r.days[0].absent} absent, ${r.days[0].leave} on leave` : title,
    html: page({ title, body: w.html.join("\n") + button("Open attendance", link), footer, wide: true }),
    text: [title, "", ...w.text, `Open attendance: ${link}`, "", footer].join("\n"),
  };
}
