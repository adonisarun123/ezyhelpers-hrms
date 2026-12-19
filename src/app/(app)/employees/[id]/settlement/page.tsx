import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { requirePermission } from "@/lib/auth";
import { EXIT_REASONS, type ExitReason } from "@/lib/employee-schema";
import { rupees } from "@/lib/format";
import { serviceLength, settlementTotals, type SettlementFigures } from "@/lib/settlement";
import { getSettlement, settlementSuggestions } from "@/lib/settlement-data";
import { reopenSettlement, resetSettlement, saveSettlement } from "../../settlement-actions";

const fmtDate = (d: string | null) =>
  d ? new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "-";

function Num({ name, label, value, hint, step = 1, locked }: { name: string; label: string; value: number; hint?: string; step?: number; locked: boolean }) {
  return (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <input className="input" id={name} name={name} type="number" min={0} step={step} defaultValue={value} readOnly={locked} inputMode="decimal" />
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export default async function Settlement({ params, searchParams }: PageProps<"/employees/[id]/settlement">) {
  await requirePermission("payroll");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const { error, ok } = await searchParams;
  const e = await db.query.employees.findFirst({ where: eq(schema.employees.id, id) });
  if (!e) notFound();
  const back = { href: `/employees/${id}`, label: e.name };
  if (e.status !== "exited") {
    return (
      <div className="space-y-6">
        <PageHeader back={back} title="Final settlement" />
        <p className="card p-6 text-sm text-slate-600">Mark {e.name} as left first, with their last working day. The settlement is worked out from that date.</p>
      </div>
    );
  }
  const saved = await getSettlement(id);
  const s = await settlementSuggestions(e);
  const f: SettlementFigures & { salaryDays: number; otherEarningsNote?: string | null; otherDeductionsNote?: string | null; remarks?: string | null } =
    saved ?? { ...s.figures, salaryDays: s.salaryDays };
  const t = settlementTotals(f);
  const locked = saved?.status === "final";
  const len = e.dateOfJoining && e.dateOfExit ? serviceLength(e.dateOfJoining, e.dateOfExit) : null;

  return (
    <div className="space-y-6">
      <PageHeader back={back} title={`Final settlement: ${e.name}`}
        subtitle={`${e.empCode} · Left on ${fmtDate(e.dateOfExit)}${e.exitReason ? ` (${EXIT_REASONS[e.exitReason as ExitReason] ?? e.exitReason})` : ""}${len ? ` · Service ${len.years} yr ${len.months} mo` : ""}`}
        actions={locked ? (
          <>
            <a className="btn" href={`/employees/${id}/settlement/pdf`} target="_blank">Download statement</a>
            <form action={reopenSettlement.bind(null, id)}><SubmitButton className="btn-secondary" pendingText="Reopening…">Reopen</SubmitButton></form>
          </>
        ) : saved ? (
          <form action={resetSettlement.bind(null, id)}>
            <SubmitButton className="btn-secondary" pendingText="Working out…" confirm="Throw away this draft and work the figures out again?">Work out again</SubmitButton>
          </form>
        ) : null} />
      <Flash error={error} ok={ok} />
      {e.holdFinalPay && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Final pay is on hold for {e.name}. Release it on their profile before paying this settlement.
        </div>
      )}
      {!saved && (
        <p className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-slate-700">
          These figures are worked out from their salary, attendance, leave and payroll. Check each one against your policy, then save.
        </p>
      )}

      <form action={saveSettlement.bind(null, id)} className="space-y-6">
        <section className="card space-y-4 p-5">
          <h2 className="font-semibold">To pay</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <Num name="salaryDays" label="Salary days in the last month" value={f.salaryDays} step={0.5} locked={locked} />
            <Num name="salaryAmount" label="Salary for those days ₹" value={f.salaryAmount} hint={s.salaryHint} locked={locked} />
            <div />
            <Num name="leaveDays" label="Leave days to encash" value={f.leaveDays} step={0.5} locked={locked}
              hint={s.leaveLeft.length ? `Paid leave left this year: ${s.leaveLeft.join(", ")}. Encash only what your policy allows.` : "No paid leave balance is tracked."} />
            <Num name="leaveRate" label="Pay per leave day ₹" value={f.leaveRate} hint={`Suggested: monthly gross ÷ 30 = ₹${s.perDay}. Use your policy's rate.`} locked={locked} />
            <div className="self-end pb-2 text-sm text-slate-600">Leave encashment: <strong>{rupees(t.leaveAmount)}</strong></div>
            <Num name="gratuity" label="Gratuity ₹" value={f.gratuity} hint={s.gratuityHint} locked={locked} />
            <Num name="otherEarnings" label="Other payments ₹" value={f.otherEarnings} hint="Bonus, incentive or reimbursement still owed" locked={locked} />
            <div>
              <label className="label" htmlFor="otherEarningsNote">What the other payment is</label>
              <input className="input" id="otherEarningsNote" name="otherEarningsNote" defaultValue={f.otherEarningsNote ?? ""} readOnly={locked} maxLength={300} />
            </div>
          </div>
        </section>

        <section className="card space-y-4 p-5">
          <h2 className="font-semibold">To recover</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <Num name="noticeDays" label="Notice period days not served" value={f.noticeDays} step={0.5} locked={locked} />
            <Num name="noticeRate" label="Recovery per day ₹" value={f.noticeRate} hint={`Suggested: monthly gross ÷ 30 = ₹${s.perDay}`} locked={locked} />
            <div className="self-end pb-2 text-sm text-slate-600">Notice recovery: <strong>{rupees(t.noticeAmount)}</strong></div>
            <Num name="advanceRecovery" label="Salary advance or loan still owed ₹" value={f.advanceRecovery} locked={locked} />
            <Num name="otherDeductions" label="Other recoveries ₹" value={f.otherDeductions} hint="e.g. laptop or ID card not returned" locked={locked} />
            <div>
              <label className="label" htmlFor="otherDeductionsNote">What the other recovery is</label>
              <input className="input" id="otherDeductionsNote" name="otherDeductionsNote" defaultValue={f.otherDeductionsNote ?? ""} readOnly={locked} maxLength={300} />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="remarks">Remarks on the statement</label>
            <textarea className="input" id="remarks" name="remarks" rows={2} defaultValue={f.remarks ?? ""} readOnly={locked} maxLength={300} />
          </div>
        </section>

        <section className="card flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="text-sm text-slate-600">
            To pay {rupees(t.earnings)} − to recover {rupees(t.deductions)} =
            <span className={`ml-2 text-xl font-semibold ${t.net < 0 ? "text-red-700" : "text-slate-900"}`}>{rupees(t.net)}</span>
            {t.net < 0 && <span className="ml-2 text-red-700">They owe the company this amount.</span>}
            {!locked && <p className="mt-1 text-xs text-slate-500">Totals update when you save.</p>}
          </div>
          {!locked && (
            <div className="flex flex-wrap gap-2">
              <SubmitButton className="btn-secondary" pendingText="Saving…">Save draft</SubmitButton>
              <SubmitButton name="finalize" value="1" pendingText="Saving…" confirm="Mark this settlement as final? You can reopen it later if something changes.">Save and mark final</SubmitButton>
            </div>
          )}
        </section>
      </form>
      <p className="text-xs text-slate-500">
        Gratuity uses 15/26 of the last Basic per year of service from 5 years, capped at ₹20 lakh. Income tax on the settlement
        is not worked out here. Check both with your CA.
      </p>
    </div>
  );
}
