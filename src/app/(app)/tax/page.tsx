import Link from "next/link";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { PageHeader } from "@/components/page-header";
import { DownloadIcon } from "@/components/icons";
import { requirePermission } from "@/lib/auth";
import { num, periodLabel } from "@/lib/format";
import { currentFy, form16For, fyLabel, fyMonths } from "@/lib/tax";
import { getStatutorySettings } from "@/lib/settings";

const VIEWS = [["declarations", "Declarations"], ["form16", "Form 16"], ["24q", "Quarterly TDS (24Q)"]] as const;
const STATUS = {
  none: ["Not submitted", "bg-slate-100 text-slate-600"],
  submitted: ["Waiting for review", "bg-amber-50 text-amber-800"],
  approved: ["Approved", "bg-brand-50 text-brand-700"],
  rejected: ["Sent back", "bg-red-50 text-red-700"],
} as const;

export default async function TaxPage({ searchParams }: PageProps<"/tax">) {
  await requirePermission("tax");
  const sp = await searchParams;
  const cur = currentFy();
  const fy = Number(sp.fy) >= 2020 && Number(sp.fy) <= cur + 1 ? Number(sp.fy) : cur;
  const view = VIEWS.find(([k]) => k === sp.view)?.[0] ?? "declarations";
  const staff = (await db.select().from(schema.employees).where(eq(schema.employees.payrollStatus, "on_payroll")))
    .filter((e) => e.tdsApplicable).sort((a, b) => a.empCode.localeCompare(b.empCode));
  const link = (v: string, y = fy) => `/tax?view=${v}&fy=${y}`;

  return (
    <div className="space-y-6">
      <PageHeader title="Income tax" subtitle="Tax declarations, Form 16 and quarterly TDS working sheets."
        actions={<form className="flex items-center gap-2">
          <input type="hidden" name="view" value={view} />
          <select className="input" name="fy" defaultValue={fy} aria-label="Financial year">
            {[cur + 1, cur, cur - 1, cur - 2].map((y) => <option key={y} value={y}>{fyLabel(y)}</option>)}
          </select>
          <button className="btn-secondary">Show</button>
        </form>} />
      <nav className="flex gap-1 border-b border-slate-200 text-sm">
        {VIEWS.map(([k, l]) => (
          <Link key={k} href={link(k)} className={`-mb-px border-b-2 px-3 py-2 ${view === k ? "border-brand-600 font-medium text-brand-700" : "border-transparent text-slate-600 hover:text-brand-700"}`}>{l}</Link>
        ))}
      </nav>
      <Flash error={sp.error} ok={sp.ok} />
      {view === "declarations" && <Declarations fy={fy} staff={staff} />}
      {view === "form16" && <Form16List fy={fy} staff={staff} />}
      {view === "24q" && <Quarterly fy={fy} />}
    </div>
  );
}

type Staff = (typeof schema.employees.$inferSelect)[];

async function Declarations({ fy, staff }: { fy: number; staff: Staff }) {
  const decls = new Map((await db.select().from(schema.taxDeclarations).where(eq(schema.taxDeclarations.fyStart, fy))).map((d) => [d.employeeId, d]));
  const waiting = staff.filter((e) => decls.get(e.id)?.status === "submitted").length;
  return (
    <>
      <p className="text-sm text-slate-600">
        Staff choose the new or old regime and declare rent and investments under <strong>My tax</strong>. You can also fill it in for them.
        Anyone without an approved declaration is taxed under the new regime. {waiting > 0 && <strong className="text-amber-800">{waiting} waiting for review.</strong>}
      </p>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Employee</th><th>Regime</th><th className="text-right">Rent / month</th><th className="text-right">Deductions declared</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {staff.map((e) => {
              const d = decls.get(e.id);
              const st = STATUS[d?.status ?? "none"];
              const ded = d ? d.sec80c + d.sec80d + d.homeLoanInterest + d.nps80ccd1b : 0;
              return (
                <tr key={e.id}>
                  <td><div className="font-medium">{e.name}</div><div className="text-xs text-slate-500">{e.empCode}</div></td>
                  <td>{d ? (d.regime === "old" ? "Old" : "New") : "New (default)"}</td>
                  <td className="text-right">{d?.rentMonthly ? num(d.rentMonthly) : "—"}</td>
                  <td className="text-right">{ded ? num(ded) : "—"}</td>
                  <td><span className={`badge ${st[1]}`}>{st[0]}</span></td>
                  <td className="text-right"><Link className="text-brand-700 hover:underline" href={`/tax/declarations/${e.id}?fy=${fy}`}>{d?.status === "submitted" ? "Review" : d ? "Open" : "Fill in"}</Link></td>
                </tr>
              );
            })}
            {staff.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-slate-500">No one on payroll has TDS switched on.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

async function Form16List({ fy, staff }: { fy: number; staff: Staff }) {
  const settings = await getStatutorySettings();
  const rows = (await Promise.all(staff.map((e) => form16For(e.id, fy)))).filter((r) => r && (r.months.length || r.openingGross));
  const missingEmployer = !settings.employerName || !settings.employerTan;
  return (
    <>
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <p><strong>These are drafts of Form 16 Part B</strong> (the salary and tax working), built from finalized payslips. Part A must be downloaded from the TRACES portal, which this app cannot do.
          Have your CA check each draft before you issue it.</p>
        {missingEmployer && <p className="mt-1">Add the company name and TAN under <Link className="underline" href="/settings">Settings → Employer details</Link> first.</p>}
      </div>
      <div className="flex justify-end">
        <a className="btn-secondary" href={`/tax/form16?fy=${fy}`}><DownloadIcon className="h-4 w-4" /> Download all (PDF)</a>
      </div>
      <div className="card overflow-x-auto">
        <table className="table whitespace-nowrap">
          <thead><tr><th>Employee</th><th>Months</th><th className="text-right">Gross salary</th><th className="text-right">Tax for the year</th><th className="text-right">TDS deducted</th><th className="text-right">Difference</th><th></th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const diff = r!.working ? r!.working.tax - r!.tdsDeducted : null;
              return (
                <tr key={r!.employee.id}>
                  <td><div className="font-medium">{r!.employee.name}</div><div className="text-xs text-slate-500">{r!.employee.empCode} · {r!.working?.regime === "old" ? "Old regime" : "New regime"}</div></td>
                  <td>{r!.months.length}</td>
                  <td className="text-right">{num(r!.working?.gross ?? 0)}</td>
                  <td className="text-right">{r!.working ? num(r!.working.tax) : <span className="text-red-700">{r!.error}</span>}</td>
                  <td className="text-right">{num(r!.tdsDeducted)}</td>
                  <td className={`text-right ${diff && Math.abs(diff) > 0 ? "text-amber-700" : ""}`}>{diff === null ? "—" : diff === 0 ? "0" : `${diff > 0 ? "Short " : "Excess "}${num(Math.abs(diff))}`}</td>
                  <td className="text-right"><a className="text-brand-700 hover:underline" href={`/tax/form16?fy=${fy}&employee=${r!.employee.id}`}>PDF</a></td>
                </tr>
              );
            })}
            {rows.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-slate-500">No finalized payslips in {fyLabel(fy)} yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

async function Quarterly({ fy }: { fy: number }) {
  const runs = await db.select().from(schema.payrollRuns).where(eq(schema.payrollRuns.status, "finalized"));
  const months = fyMonths(fy);
  const quarters = [0, 1, 2, 3].map((q) => months.slice(q * 3, q * 3 + 3).map((m) => ({
    ...m, run: runs.find((r) => r.year === m.year && r.month === m.month) ?? null,
  })));
  return (
    <>
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        These Excel sheets list salary paid, TDS and challan details per quarter, to help you or your CA prepare the 24Q return in the
        government&apos;s Return Preparation Utility. They are <strong>not</strong> a file you can upload directly. Enter each month&apos;s TDS challan on the payroll page.
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {quarters.map((q, i) => (
          <section key={i} className="card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">Q{i + 1} · {periodLabel(q[0].year, q[0].month).split(" ")[0]} to {periodLabel(q[2].year, q[2].month)}</h2>
              <a className="btn-secondary px-3 py-1.5 text-sm" href={`/tax/24q?fy=${fy}&q=${i + 1}`}><DownloadIcon className="h-4 w-4" /> Excel</a>
            </div>
            <ul className="space-y-1 text-sm">
              {q.map((m) => (
                <li key={m.month} className="flex justify-between gap-2">
                  <span>{periodLabel(m.year, m.month)}</span>
                  {!m.run ? <span className="text-slate-400">No finalized payroll</span>
                    : m.run.tdsBsrCode && m.run.tdsDepositDate ? <span className="text-brand-700">Challan entered</span>
                    : <Link className="text-amber-700 hover:underline" href={`/payroll/${m.run.id}#file`}>Add challan details</Link>}
                </li>
              ))}
            </ul>
            {i === 3 && <p className="mt-2 text-xs text-slate-500">Q4 also includes the yearly salary details (Annexure II).</p>}
          </section>
        ))}
      </div>
    </>
  );
}
