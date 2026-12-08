import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { requireAdmin } from "@/lib/auth";
import { periodLabel, rupees } from "@/lib/format";
import { createRunAction } from "./actions";
import { SubmitButton } from "@/components/submit-button";

export default async function Payroll({ searchParams }: PageProps<"/payroll">) {
  await requireAdmin();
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

  const now = new Date();
  const defaultPeriod = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Payroll</h1>
        <p className="text-sm text-slate-500">One run per month. Only staff on payroll are included.</p>
      </div>
      <Flash error={error} ok={ok} />
      <form action={createRunAction} className="card flex flex-wrap items-end gap-3 p-5">
        <div>
          <label className="label" htmlFor="period">Month</label>
          <input className="input" id="period" name="period" type="month" defaultValue={defaultPeriod} required />
        </div>
        <SubmitButton pendingText="Preparing payslips…">Start or open payroll run</SubmitButton>
      </form>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Period</th><th>Payslips</th><th>Total net pay</th><th>Status</th></tr></thead>
          <tbody>
            {runs.length === 0 && (
              <tr><td colSpan={4} className="py-8 text-center text-slate-500">No payroll runs yet.</td></tr>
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
