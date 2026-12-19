import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { PageHeader } from "@/components/page-header";
import { FinalizeButton, PayrollInputs, type InputRow } from "@/components/payroll-inputs";
import { SubmitButton } from "@/components/submit-button";
import { CheckIcon, DownloadIcon } from "@/components/icons";
import { requirePermission } from "@/lib/auth";
import { payrollSummaries } from "@/lib/attendance";
import { payWindow, type MonthSummary } from "@/lib/attendance-calc";
import { getStatutorySettings } from "@/lib/settings";
import { categoryLabel, num, num1, periodLabel, rupees } from "@/lib/format";
import { deleteRunAction, finalizeAction, loadAttendanceLopAction, recalculateAction } from "../actions";
import { saveChallan } from "../../tax/actions";

function Step({ n, title, done, active, children, id }: {
  n: number; title: string; done?: boolean; active?: boolean; children: React.ReactNode; id?: string;
}) {
  return (
    <section id={id} className={`card scroll-mt-6 ${active ? "ring-2 ring-brand-200" : ""}`}>
      <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
          done ? "bg-brand-600 text-white" : active ? "bg-brand-100 text-brand-800" : "bg-slate-100 text-slate-500"}`}>
          {done ? <CheckIcon className="h-4 w-4" /> : n}
        </span>
        <h2 className="font-semibold">{title}</h2>
      </div>
      {children}
    </section>
  );
}

const fmtDate = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Short attendance breakdown shown under each name, e.g. "Present 22 · Absent 2 · Half days 1". */
function attendanceNote(s: MonthSummary | undefined) {
  if (!s) return null;
  const parts: [string, number][] = [
    ["Present", s.present], ["Absent", s.absent], ["Half days", s.halfDays],
    ["Paid leave", s.paidLeave], ["Unpaid leave", s.unpaidLeave], ["Not yet joined or left", s.notEmployed],
  ];
  return parts.filter(([, n]) => n > 0).map(([l, n]) => `${l} ${n}`).join(" · ");
}

export default async function PayrollRun({ params, searchParams }: PageProps<"/payroll/[id]">) {
  await requirePermission("payroll");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const { error, ok } = await searchParams;
  const run = await db.query.payrollRuns.findFirst({ where: eq(schema.payrollRuns.id, id) });
  if (!run) notFound();
  const slips = await db.select().from(schema.payslips)
    .where(eq(schema.payslips.runId, id)).orderBy(asc(schema.payslips.empCode));
  const draft = run.status === "draft";
  const period = periodLabel(run.year, run.month);

  let attendance: Map<number, MonthSummary> = new Map();
  const window = payWindow(run.year, run.month, (await getStatutorySettings()).attendanceCutoffDay);
  if (draft && slips.length) {
    const staff = await db.select().from(schema.employees);
    const ids = new Set(slips.map((s) => s.employeeId));
    attendance = (await payrollSummaries(staff.filter((e) => ids.has(e.id)), run.year, run.month)).summaries;
  }
  const windowLabel = `${fmtDate(window.first)} to ${fmtDate(window.last)}`;

  const rows: InputRow[] = slips.map((s) => ({
    employeeId: s.employeeId, name: s.name, code: s.empCode, category: categoryLabel(s.category),
    daysInMonth: s.daysInMonth, lop: s.lopDays, attendanceLop: attendance.get(s.employeeId)?.lop ?? null,
    attendanceNote: attendanceNote(attendance.get(s.employeeId)),
    incentive: s.incentive, reimbursement: s.reimbursement, recovery: s.recovery, note: s.extrasNote ?? "",
  }));

  const statutoryIssues = [
    ...slips.filter((s) => s.pfEmployee > 0 && !s.uan).map((s) => `${s.name}: PF is deducted but there is no UAN, so they are left out of the EPF file. Add the UAN on their employee page.`),
    ...slips.filter((s) => s.esiEmployee > 0 && !s.esiNumber).map((s) => `${s.name}: ESI is deducted but there is no ESI number, so they are left out of the ESIC file. Add it on their employee page.`),
    ...slips.filter((s) => !s.bankAccount).map((s) => `${s.name}: no bank account number, so the bank transfer sheet has a blank row for them.`),
  ];
  const sum = (f: (s: (typeof slips)[number]) => number) => slips.reduce((a, s) => a + f(s), 0);
  const totals: [string, number, string][] = [
    ["Total take-home pay", sum((s) => s.net), "What goes to employees' bank accounts"],
    ["Total gross pay", sum((s) => s.gross), "Salary earned before deductions"],
    ["PF to deposit", sum((s) => s.pfEmployee + s.pfEmployerEps + s.pfEmployerEpf + s.edli + s.pfAdmin), "Employee + employer share, with EDLI and admin"],
    ["ESI to deposit", sum((s) => s.esiEmployee + s.esiEmployer), "Employee + employer share"],
    ["Professional tax", sum((s) => s.pt), "Pay to each state (by office)"],
    ["TDS to deposit", sum((s) => s.tds), "Income tax deducted"],
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/payroll", label: "Payroll" }}
        title={`Payroll for ${period}`}
        subtitle={draft
          ? `Draft · ${slips.length} employee${slips.length === 1 ? "" : "s"} on payroll. Nothing is shared with employees until you finalize.`
          : `Finalized on ${run.finalizedAt?.toLocaleDateString("en-IN") ?? ""}. Payslips are locked and employees can see them.`}
        actions={draft ? (
          <form action={deleteRunAction.bind(null, id)}>
            <SubmitButton className="btn-secondary text-red-700" confirm="Delete this draft? You can start the month again afterwards.">
              Delete draft
            </SubmitButton>
          </form>
        ) : <span className="badge bg-brand-50 text-brand-700">Finalized</span>}
      />
      <Flash error={error} ok={ok} />

      {run.warnings && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <div className="mb-1 font-medium">{draft ? "Please check before finalizing" : "Notes from the last calculation"}</div>
          <ul className="list-disc space-y-1 pl-5">
            {run.warnings.split("\n").map((w, i) => <li key={i}>{w}</li>)}
          </ul>
        </div>
      )}

      {draft && (
        <Step n={1} title="Enter this month's changes" active>
          <p className="px-5 pt-4 text-sm text-slate-600">
            Salary follows attendance. Unpaid days are filled in from <a className="text-brand-700 underline" href="/attendance">attendance</a> and
            approved leave for <strong>{windowLabel}</strong> (change this period under Settings, Holidays and weekly off). Absent and
            unpaid leave days count as 1, half days as 0.5, and days before joining or after leaving are not paid. Change a number only if you need to. Add any bonus, reimbursement or advance recovery for
            this month, leave the rest blank, then press <strong>Save and calculate</strong>.
          </p>
          {rows.length ? (
            <PayrollInputs rows={rows} saveAction={recalculateAction.bind(null, id)}
              reloadAction={loadAttendanceLopAction.bind(null, id)} />
          ) : (
            <p className="px-5 py-8 text-center text-sm text-slate-500">
              No one is on payroll for this month. Mark employees as &ldquo;On payroll&rdquo; on their employee page.
            </p>
          )}
        </Step>
      )}

      <Step n={draft ? 2 : 1} title={draft ? "Check the numbers" : "Payslips"} id="review" done={!draft}>
        <div className="grid grid-cols-2 gap-3 p-5 md:grid-cols-3 xl:grid-cols-6">
          {totals.map(([l, v, hint]) => (
            <div key={l} className="rounded-lg bg-slate-50 p-3" title={hint}>
              <div className="text-xs text-slate-500">{l}</div>
              <div className="mt-1 font-semibold">{rupees(v)}</div>
            </div>
          ))}
        </div>
        <div className="overflow-x-auto border-t border-slate-100">
          <table className="table whitespace-nowrap">
            <thead>
              <tr>
                <th>Employee</th><th>Paid days</th><th className="text-right">Gross pay</th>
                <th className="text-right">Deductions</th><th className="text-right">Take-home</th><th></th>
              </tr>
            </thead>
            <tbody>
              {slips.map((s) => {
                const parts = [
                  s.pfEmployee && `PF ${num(s.pfEmployee)}`, s.esiEmployee && `ESI ${num(s.esiEmployee)}`,
                  s.pt && `PT ${num(s.pt)}`, s.tds && `TDS ${num(s.tds)}`, s.recovery && `Recovery ${num(s.recovery)}`,
                ].filter(Boolean).join(" · ");
                const extras = [
                  s.incentive && `incl. bonus ${num(s.incentive)}`, s.reimbursement && `+ reimbursement ${num(s.reimbursement)}`,
                ].filter(Boolean).join(" ");
                return (
                  <tr key={s.id}>
                    <td><div className="font-medium">{s.name}</div><div className="text-xs text-slate-500">{s.empCode}</div></td>
                    <td>{num1(s.paidDays)} of {s.daysInMonth}</td>
                    <td className="text-right">{num(s.gross)}{extras && <div className="text-xs text-slate-500">{extras}</div>}</td>
                    <td className="text-right">{num(s.totalDeductions)}{parts && <div className="text-xs text-slate-500">{parts}</div>}</td>
                    <td className="text-right font-semibold">{num(s.net)}</td>
                    <td className="text-right"><a className="text-brand-700 hover:underline" href={`/payslips/${s.id}/pdf`} target="_blank">View payslip</a></td>
                  </tr>
                );
              })}
              {slips.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-slate-500">No payslips yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </Step>

      {draft && slips.length > 0 && (
        <Step n={3} title="Finalize">
          <div className="space-y-3 p-5">
            <p className="text-sm text-slate-600">
              When the numbers look right, finalize. Payslips are then locked, employees can download them, and the
              bank and statutory files below become final.
            </p>
            <FinalizeButton action={finalizeAction.bind(null, id)} />
          </div>
        </Step>
      )}

      <Step id="file" n={draft ? 4 : 2} title="Pay salaries and file returns" done={false} active={!draft}>
        <div className="space-y-4 p-5">
          {draft && <p className="text-sm text-amber-800">These files are drafts until you finalize.</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              [`/payroll/${id}/bank`, "Bank transfer sheet", "Excel list of account, IFSC and take-home pay for your bank's bulk transfer."],
              [`/payroll/${id}/payslips`, "All payslips (PDF)", "Every payslip in one file, for printing or sharing."],
              [`/payroll/${id}/ecr`, "EPF return file (ECR)", "Upload on the EPFO employer portal."],
              [`/payroll/${id}/esic`, "ESIC contribution file", "Upload on the ESIC employer portal."],
            ].map(([href, title, desc]) => (
              <a key={href} href={href} className="flex items-start gap-3 rounded-lg border border-slate-200 p-4 hover:border-brand-300 hover:bg-brand-50/40">
                <DownloadIcon className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
                <span><span className="block font-medium">{title}</span><span className="text-sm text-slate-500">{desc}</span></span>
              </a>
            ))}
          </div>
          <p className="text-xs text-slate-500">Check the EPF and ESIC file layouts against the current portal templates before your first upload.</p>
          {!draft && sum((s) => s.tds) > 0 && (
            <form action={saveChallan.bind(null, id)} className="rounded-lg border border-slate-200 p-4">
              <h3 className="font-medium">TDS deposit for this month</h3>
              <p className="mb-3 text-sm text-slate-500">
                After paying {rupees(sum((s) => s.tds))} TDS to the government, copy these from the challan receipt. They go on Form 16 and the 24Q sheet.
              </p>
              <div className="flex flex-wrap items-end gap-3">
                <div><label className="label" htmlFor="tdsBsrCode">BSR code</label>
                  <input className="input w-32" id="tdsBsrCode" name="tdsBsrCode" inputMode="numeric" pattern="[0-9]{7}" placeholder="7 digits" defaultValue={run.tdsBsrCode ?? ""} /></div>
                <div><label className="label" htmlFor="tdsDepositDate">Date of deposit</label>
                  <input className="input" id="tdsDepositDate" name="tdsDepositDate" type="date" defaultValue={run.tdsDepositDate ?? ""} /></div>
                <div><label className="label" htmlFor="tdsChallanSerial">Challan serial no.</label>
                  <input className="input w-32" id="tdsChallanSerial" name="tdsChallanSerial" inputMode="numeric" pattern="[0-9]{1,5}" placeholder="Up to 5 digits" defaultValue={run.tdsChallanSerial ?? ""} /></div>
                <SubmitButton className="btn-secondary" pendingText="Saving…">Save</SubmitButton>
              </div>
            </form>
          )}
          {statutoryIssues.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-sm text-amber-800">
              {statutoryIssues.map((w) => <li key={w}>{w}</li>)}
            </ul>
          )}
        </div>
      </Step>
    </div>
  );
}
