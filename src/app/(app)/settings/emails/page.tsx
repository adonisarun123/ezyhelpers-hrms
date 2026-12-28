import Link from "next/link";
import { asc, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { ReportRecipient } from "@/db/schema";
import { Flash } from "@/components/flash";
import { SubmitButton } from "@/components/submit-button";
import { requirePermission } from "@/lib/auth";
import { WEEKDAYS } from "@/lib/dates";
import { getEmailSettings } from "@/lib/mail/outbox";
import { addressOf, cannotSend } from "@/lib/mail/rules";
import { REPORT_KINDS } from "@/lib/reports/build";
import { SettingsNav } from "../nav";
import { removeRecipient, saveEmailSettings, saveRecipient, sendAgain, sendMeReport } from "./actions";

const KIND: Record<string, string> = {
  leave: "Leave", permission: "Permission", report_daily: "Daily report", report_weekly: "Weekly report", report_monthly: "Monthly report", test: "Report sent to yourself",
};
const REPORT = { daily: "Daily", weekly: "Weekly", monthly: "Monthly" } as const;
const STATUS: Record<string, [string, string]> = {
  queued: ["Waiting", "bg-amber-50 text-amber-700"], sending: ["Sending", "bg-amber-50 text-amber-700"], sent: ["Sent", "bg-emerald-50 text-emerald-700"],
  failed: ["Failed", "bg-red-50 text-red-700"], skipped: ["Not sent", "bg-slate-100 text-slate-600"],
};
const hourLabel = (h: number) => `${h % 12 || 12}:00 ${h < 12 ? "am" : "pm"}`;
const check = "h-4 w-4 accent-brand-600";

function RecipientForm({ r }: { r?: ReportRecipient }) {
  const id = r?.id ?? "new";
  return (
    <li className="flex flex-wrap items-end gap-2 border-b border-slate-100 py-3 last:border-0">
      <form action={saveRecipient.bind(null, r?.id ?? null)} className="flex grow flex-wrap items-end gap-3">
        <div className="w-44"><label className="label" htmlFor={`name-${id}`}>Name</label><input className="input" id={`name-${id}`} name="name" defaultValue={r?.name ?? ""} /></div>
        <div className="min-w-56 grow"><label className="label" htmlFor={`email-${id}`}>Email</label><input className="input" id={`email-${id}`} name="email" type="email" required defaultValue={r?.email ?? ""} /></div>
        {REPORT_KINDS.map((k) => (
          <label key={k} className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name={k} defaultChecked={r?.[k] ?? true} className={check} />{REPORT[k]}</label>
        ))}
        <SubmitButton className={r ? "btn-secondary" : "btn"}>{r ? "Save" : "Add"}</SubmitButton>
      </form>
      {r && <form action={removeRecipient.bind(null, r.id)}><SubmitButton className="btn-secondary" confirm={`Stop sending reports to ${r.email}?`}>Remove</SubmitButton></form>}
    </li>
  );
}

export default async function EmailsPage({ searchParams }: PageProps<"/settings/emails">) {
  const session = await requirePermission("settings");
  const { error, ok } = await searchParams;
  const blocked = cannotSend(process.env);
  const O = schema.emailOutbox;
  const [s, recipients, staff, log] = await Promise.all([
    getEmailSettings(),
    db.select().from(schema.reportRecipients).orderBy(asc(schema.reportRecipients.email)),
    db.select({ id: schema.employees.id, name: schema.employees.name, email: schema.employees.email, personalEmail: schema.employees.personalEmail })
      .from(schema.employees).where(eq(schema.employees.status, "active")).orderBy(asc(schema.employees.name)),
    db.select({ id: O.id, kind: O.kind, toEmail: O.toEmail, toName: O.toName, subject: O.subject, status: O.status, problem: O.problem, createdAt: O.createdAt })
      .from(O).orderBy(desc(O.createdAt), desc(O.id)).limit(50),
  ]);
  const noEmail = staff.filter((e) => !addressOf(e));
  return (
    <div className="space-y-6">
      <SettingsNav active="/settings/emails" />
      <Flash error={error} ok={ok} />
      {blocked && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span className="font-medium">Emails are not going out.</span> {blocked.replace("Not sent: ", "").replace(/^./, (c) => c.toUpperCase())}.
        </div>
      )}
      {!blocked && !process.env.CRON_SECRET && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span className="font-medium">Reports are not scheduled yet.</span> Leave emails are going out, but the hourly job needs CRON_SECRET set in Vercel.
        </div>
      )}

      <form action={saveEmailSettings} className="card space-y-4 p-5">
        <h2 className="font-semibold">What goes out</h2>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="leaveToEmployee" defaultChecked={s.leaveToEmployee} className={`mt-0.5 ${check}`} />
          <span>Email the employee when their leave or permission is recorded, approved, rejected or cancelled</span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="leaveToApprovers" defaultChecked={s.leaveToApprovers} className={`mt-0.5 ${check}`} />
          <span>Email their manager and HR when someone asks for leave or a permission</span>
        </label>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="label" htmlFor="reportHour">Reports go out at (India time)</label>
            <select className="input" id="reportHour" name="reportHour" defaultValue={s.reportHour}>
              {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="weeklyDay">Weekly report on</label>
            <select className="input" id="weeklyDay" name="weeklyDay" defaultValue={s.weeklyDay}>
              {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
            </select>
          </div>
          <SubmitButton>Save</SubmitButton>
        </div>
        <p className="text-sm text-slate-500">
          The daily report goes out on working days. The weekly one covers the seven days ending that day. The monthly one goes out on the 1st, for the month before.
        </p>
      </form>

      <section className="card p-5">
        <h2 className="font-semibold">Who gets the attendance reports</h2>
        <p className="mt-1 text-sm text-slate-500">Reports name who was absent or on leave, so add only people who should see that.</p>
        <ul className="mt-2">
          {recipients.map((r) => <RecipientForm key={r.id} r={r} />)}
          <RecipientForm key={`new-${recipients.length}`} />
        </ul>
      </section>

      <section className="card p-5">
        <h2 className="font-semibold">See a report</h2>
        <p className="mt-1 text-sm text-slate-500">Open one here, or send it only to yourself ({session.email}).</p>
        <ul className="mt-3 space-y-2">
          {REPORT_KINDS.map((k) => (
            <li key={k} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="w-20 font-medium">{REPORT[k]}</span>
              <a className="btn-secondary" href={`/settings/emails/preview/${k}`} target="_blank" rel="noreferrer">Open</a>
              <form action={sendMeReport.bind(null, k)}><SubmitButton className="btn-secondary" pendingText="Sending…">Send to me</SubmitButton></form>
            </li>
          ))}
        </ul>
      </section>

      {noEmail.length > 0 && (
        <section className="card p-5">
          <h2 className="font-semibold">Staff with no email address ({noEmail.length})</h2>
          <p className="mt-1 text-sm text-slate-500">They will not get leave emails until an official or personal email is added to their profile.</p>
          <p className="mt-2 text-sm">
            {noEmail.map((e, i) => (
              <span key={e.id}>{i > 0 && ", "}<Link className="text-brand-700 hover:underline" href={`/employees/${e.id}?tab=personal`}>{e.name}</Link></span>
            ))}
          </p>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="font-semibold">Last 50 emails</h2>
        <div className="card overflow-x-auto">
          <table className="table">
            <thead><tr><th>When</th><th>To</th><th>Email</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {log.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-slate-500">No emails yet.</td></tr>}
              {log.map((e) => (
                <tr key={e.id} className="align-top">
                  <td className="text-sm whitespace-nowrap text-slate-600">{e.createdAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</td>
                  <td className="text-sm"><div className="font-medium">{e.toName ?? e.toEmail}</div>{e.toName && <div className="text-xs text-slate-500">{e.toEmail ?? "no address"}</div>}</td>
                  <td className="text-sm"><div>{e.subject}</div><div className="text-xs text-slate-500">{KIND[e.kind] ?? e.kind}</div></td>
                  <td className="text-sm"><span className={`badge ${STATUS[e.status]?.[1] ?? ""}`}>{STATUS[e.status]?.[0] ?? e.status}</span>{e.problem && <div className="mt-1 text-xs text-slate-500">{e.problem}</div>}</td>
                  <td>{(e.status === "failed" || e.status === "skipped") && <form action={sendAgain.bind(null, e.id)}><SubmitButton className="text-sm text-brand-700 hover:underline">Send again</SubmitButton></form>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
