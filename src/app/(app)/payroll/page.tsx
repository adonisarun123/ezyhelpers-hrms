import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { requirePermission } from "@/lib/auth";
import { periodLabel, rupees } from "@/lib/format";
import { createRunAction } from "./actions";
import { SubmitButton } from "@/components/submit-button";
import { PageHeader } from "@/components/page-header";
import { todayIst } from "@/lib/dates";

export default async function Payroll({ searchParams }: PageProps<"/payroll">) {
  await requirePermission("payroll");
  const { error, ok } = await searchParams;
  const runs = await db
    .select({
      id: schema.payrollRuns.id,
      year: schema.payrollRuns.year,
      month: schema.payrollRuns.month,
      status: schema.payrollRuns.status,
      count: sql<number>`count(${schema.payslips.id})::int`,
      net: sql<number>`coalesce(sum(${schema.payslips.net}), 0)::int`,
    })
    .from(schema.payrollRuns)
    .leftJoin(schema.payslips, eq(schema.payslips.runId, schema.payrollRuns.id))
    .groupBy(schema.payrollRuns.id)
    .orderBy(desc(schema.payrollRuns.year), desc(schema.payrollRuns.month));

  // Suggest the current month (IST), or the month after the latest finalized run if that is later.
  const today = todayIst();
  let [y, m] = today.split("-").map(Number);
  const latest = runs[0];
  if (latest && latest.status === "finalized" && (latest.year > y || (latest.year === y && latest.month >= m))) {
    y = latest.month === 12 ? latest.year + 1 : latest.year;
    m = latest.month === 12 ? 1 : latest.month + 1;
  }
  const openDraft = runs.find((r) => r.status === "draft");
  const defaultPeriod = `${y}-${String(m).padStart(2, "0")}`;

  return (
    <div className="space-y-6">
      <PageHeader title="Payroll" subtitle="Pay your staff in three steps: enter this month's changes, check, finalize. Only staff on payroll get payslips."
        actions={<Link href="/payroll/payslip-maker" className="btn-secondary">Make a one-off payslip</Link>} />
      <Flash error={error} ok={ok} />
      {openDraft && (
        <Link href={`/payroll/${openDraft.id}`} className="card flex items-center justify-between gap-4 border-amber-200 bg-amber-50 p-5 hover:bg-amber-100/60">
          <span>
            <span className="block font-semibold text-amber-900">{periodLabel(openDraft.year, openDraft.month)} is still a draft</span>
            <span className="text-sm text-amber-800">Continue where you left off.</span>
          </span>
          <span className="btn">Continue</span>
        </Link>
      )}
      <form action={createRunAction} className="card space-y-4 p-5">
        <div>
          <h2 className="font-semibold">Start a month</h2>
          <p className="text-sm text-slate-500">
            Payslips are prepared straight away using attendance and leave. You can change anything before you finalize.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="label" htmlFor="period">Month</label>
            <input className="input" id="period" name="period" type="month" defaultValue={defaultPeriod} required />
          </div>
          <SubmitButton pendingText="Preparing payslips…">Prepare payslips</SubmitButton>
        </div>
      </form>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Month</th><th>Payslips</th><th>Total take-home pay</th><th>Status</th></tr></thead>
          <tbody>
            {runs.length === 0 && (
              <tr><td colSpan={4} className="py-8 text-center text-slate-500">No months yet. Start your first one above.</td></tr>
            )}
            {runs.map((r) => (
              <tr key={r.id}>
                <td><Link className="font-medium text-brand-700 hover:underline" href={`/payroll/${r.id}`}>{periodLabel(r.year, r.month)}</Link></td>
                <td>{r.count}</td>
                <td>{rupees(r.net)}</td>
                <td>{r.status === "finalized"
                  ? <span className="badge bg-brand-50 text-brand-700">Finalized</span>
                  : <span className="badge bg-amber-50 text-amber-700">Draft</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
