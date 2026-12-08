import Link from "next/link";
import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireSession } from "@/lib/auth";
import { periodLabel } from "@/lib/format";
import { getStatutorySettings, missingRates } from "@/lib/settings";

export default async function Dashboard() {
  const session = await requireSession();
  if (session.role !== "hr_admin") redirect("/me");

  const staff = await db.select().from(schema.employees);
  const active = staff.filter((e) => e.status === "active");
  const onPayroll = active.filter((e) => e.payrollStatus === "on_payroll");
  const runs = await db
    .select()
    .from(schema.payrollRuns)
    .orderBy(desc(schema.payrollRuns.year), desc(schema.payrollRuns.month))
    .limit(3);

  const settings = await getStatutorySettings();
  const missing = missingRates(settings);
  const pendingLeave = (await db.select({ id: schema.leaveRequests.id }).from(schema.leaveRequests)
    .where(eq(schema.leaveRequests.status, "pending"))).length;

  const stats = [
    { label: "Active staff", value: active.length },
    { label: "Office staff", value: active.filter((e) => e.category === "office_staff").length },
    { label: "Field helpers", value: active.filter((e) => e.category === "field_helper").length },
    { label: "On payroll", value: onPayroll.length },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="text-sm text-slate-500">Overview of staff and payroll</p>
      </div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="card p-5">
            <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{s.label}</div>
            <div className="mt-2 text-3xl font-semibold">{s.value}</div>
          </div>
        ))}
      </div>
      <div className="card p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">Recent payroll runs</h2>
          <Link href="/payroll" className="text-sm text-brand-700 hover:underline">All runs</Link>
        </div>
        {runs.length === 0 ? (
          <p className="text-sm text-slate-500">No payroll runs yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {runs.map((r) => (
              <li key={r.id} className="flex items-center justify-between py-2">
                <Link href={`/payroll/${r.id}`} className="hover:underline">{periodLabel(r.year, r.month)}</Link>
                <span className="text-slate-500">{r.status === "finalized" ? "Finalized" : "Draft"}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {pendingLeave > 0 && (
        <Link href="/leave" className="block rounded-md border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800 hover:underline">
          {pendingLeave} leave request{pendingLeave === 1 ? "" : "s"} waiting for approval
        </Link>
      )}
      {missing.length > 0 ? (
        <Link href="/settings" className="block rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 hover:underline">
          Enter the PF, ESI, PT and income-tax rates in Settings before running payroll.
        </Link>
      ) : !settings.verifiedBy ? (
        <Link href="/settings" className="block rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 hover:underline">
          Statutory rates have not been marked as checked by a chartered accountant. Do not pay real salaries before that.
        </Link>
      ) : null}
    </div>
  );
}
