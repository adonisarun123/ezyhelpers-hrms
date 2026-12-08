import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { DeclarationForm } from "@/components/declaration-form";
import { Flash } from "@/components/flash";
import { PageHeader } from "@/components/page-header";
import { requirePermission } from "@/lib/auth";
import { currentFy, fyLabel, regimeEstimate, toDeclaration } from "@/lib/tax";
import { saveDeclaration } from "../../tax/actions";

const STATUS = {
  submitted: ["Waiting for HR", "bg-amber-50 text-amber-800"],
  approved: ["Approved", "bg-brand-50 text-brand-700"],
  rejected: ["Sent back by HR", "bg-red-50 text-red-700"],
} as const;

export default async function MyTax({ searchParams }: PageProps<"/me/tax">) {
  const session = await requirePermission("self");
  const sp = await searchParams;
  const cur = currentFy();
  const fy = [cur, cur + 1].includes(Number(sp.fy)) ? Number(sp.fy) : cur;
  const employee = session.employeeId
    ? await db.query.employees.findFirst({ where: eq(schema.employees.id, session.employeeId) })
    : null;
  if (!employee) return <p className="text-sm text-slate-500">This login is not linked to an employee record.</p>;
  if (employee.payrollStatus !== "on_payroll" || !employee.tdsApplicable) {
    return (
      <div>
        <PageHeader title="My tax" />
        <p className="card p-5 text-sm text-slate-600">Income tax is not deducted from your pay here, so there is nothing to declare.</p>
      </div>
    );
  }
  const d = await db.query.taxDeclarations.findFirst({
    where: and(eq(schema.taxDeclarations.employeeId, employee.id), eq(schema.taxDeclarations.fyStart, fy)),
  });
  const estimate = await regimeEstimate(employee, fy, toDeclaration(d));

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="My tax" subtitle={`Choose your tax regime for ${fyLabel(fy)} and tell HR about rent and investments.`}
        actions={<div className="flex gap-1 text-sm">
          {[cur, cur + 1].map((y) => (
            <a key={y} href={`/me/tax?fy=${y}`} className={`rounded-md px-3 py-1.5 ${y === fy ? "bg-brand-50 font-medium text-brand-700" : "text-slate-600 hover:bg-slate-100"}`}>{fyLabel(y)}</a>
          ))}
        </div>} />
      <Flash error={sp.error} ok={sp.ok} />
      {d && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className={`badge ${STATUS[d.status][1]}`}>{STATUS[d.status][0]}</span>
          {d.hrNote && <span className="text-slate-600">HR says: {d.hrNote}</span>}
        </div>
      )}
      {!estimate && <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">HR has not set up the tax rules for {fyLabel(fy)} yet. You can still submit your choice.</p>}
      <DeclarationForm action={saveDeclaration.bind(null, employee.id, fy)} initial={d ?? null} estimate={estimate} admin={false} />
    </div>
  );
}
