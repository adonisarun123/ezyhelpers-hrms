import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { requireAdmin } from "@/lib/auth";
import { categoryLabel, num, periodLabel, rupees } from "@/lib/format";
import { deleteRunAction, finalizeAction, recalculateAction } from "../actions";

export default async function PayrollRun({ params, searchParams }: PageProps<"/payroll/[id]">) {
  await requireAdmin();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const { error, ok } = await searchParams;
  const run = await db.query.payrollRuns.findFirst({ where: eq(schema.payrollRuns.id, id) });
  if (!run) notFound();
  const slips = await db.select().from(schema.payslips)
    .where(eq(schema.payslips.runId, id)).orderBy(asc(schema.payslips.empCode));
  const draft = run.status === "draft";
  const sum = (k: keyof (typeof slips)[number]) => slips.reduce((a, s) => a + (s[k] as number), 0);

  const totals = [
    ["Gross", sum("gross")], ["Net pay", sum("net")], ["PF (employee + employer)", sum("pfEmployee") + sum("pfEmployerEps") + sum("pfEmployerEpf")],
    ["ESI (employee + employer)", sum("esiEmployee") + sum("esiEmployer")], ["Professional tax", sum("pt")], ["TDS", sum("tds")],
  ] as const;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/payroll" className="text-sm text-slate-500 hover:underline">← Payroll</Link>
          <h1 className="text-2xl font-semibold">{periodLabel(run.year, run.month)}</h1>
          <p className="text-sm text-slate-500">
            {draft ? "Draft: adjust loss-of-pay days, recalculate, then finalize." : `Finalized ${run.finalizedAt?.toLocaleDateString("en-IN") ?? ""}. Payslips are locked.`}
          </p>
        </div>
        {draft && (
          <div className="flex gap-2">
            <form action={deleteRunAction.bind(null, id)}><button className="btn-danger" type="submit">Delete draft</button></form>
            <form action={finalizeAction.bind(null, id)}><button className="btn" type="submit" disabled={!slips.length}>Finalize</button></form>
          </div>
        )}
      </div>
      <Flash error={error} ok={ok} />
      {draft && run.warnings && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <div className="mb-1 font-medium">Check before finalizing</div>
          <ul className="list-disc space-y-1 pl-5">
            {run.warnings.split("\n").map((w, i) => <li key={i}>{w}</li>)}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        {totals.map(([l, v]) => (
          <div key={l} className="card p-3">
            <div className="text-xs text-slate-500">{l}</div>
            <div className="mt-1 font-semibold">{rupees(v)}</div>
          </div>
        ))}
      </div>

      <form action={recalculateAction.bind(null, id)} className="space-y-3">
        <div className="card overflow-x-auto">
          <table className="table whitespace-nowrap">
            <thead>
              <tr>
                <th>Employee</th><th>LOP days</th><th>Paid days</th><th className="text-right">Gross</th>
                <th className="text-right">PF</th><th className="text-right">ESI</th><th className="text-right">PT</th>
                <th className="text-right">TDS</th><th className="text-right">Net</th><th></th>
              </tr>
            </thead>
            <tbody>
              {slips.length === 0 && (
                <tr><td colSpan={10} className="py-8 text-center text-slate-500">No staff on payroll for this month.</td></tr>
              )}
              {slips.map((s) => (
                <tr key={s.id}>
                  <td><div className="font-medium">{s.name}</div><div className="text-xs text-slate-500">{s.empCode} · {categoryLabel(s.category)}</div></td>
                  <td>{draft
                    ? <input className="input w-20" type="number" min={0} max={s.daysInMonth} name={`lop_${s.employeeId}`} defaultValue={s.lopDays} />
                    : s.lopDays}</td>
                  <td>{s.paidDays}/{s.daysInMonth}</td>
                  <td className="text-right">{num(s.gross)}</td>
                  <td className="text-right">{num(s.pfEmployee)}</td>
                  <td className="text-right">{num(s.esiEmployee)}</td>
                  <td className="text-right">{num(s.pt)}</td>
                  <td className="text-right">{num(s.tds)}</td>
                  <td className="text-right font-semibold">{num(s.net)}</td>
                  <td className="text-right"><a className="text-brand-700 hover:underline" href={`/payslips/${s.id}/pdf`}>PDF</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {draft && <button className="btn-secondary" type="submit">Recalculate with these LOP days</button>}
      </form>
    </div>
  );
}
