import Link from "next/link";
import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { PlusIcon, SearchIcon } from "@/components/icons";
import { EmptyState, PageHeader } from "@/components/page-header";
import { requirePermission } from "@/lib/auth";
import { categoryLabel, rupees } from "@/lib/format";
import { missingDetails } from "@/lib/profile";
import { getStatutorySettings } from "@/lib/settings";
import { monthlyGross } from "@/lib/payroll/engine";
import { EMPLOYMENT_TYPES, EXIT_REASONS, WORK_MODES, type ExitReason } from "@/lib/employee-schema";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function Employees({ searchParams }: PageProps<"/employees">) {
  await requirePermission("employees");
  const esiLimit = (await getStatutorySettings()).esiWageLimit ?? undefined;
  const sp = await searchParams;
  const q = one(sp.q).trim().toLowerCase();
  const category = one(sp.category);
  const payroll = one(sp.payroll);
  const status = one(sp.status) || "active";
  const office = one(sp.office);
  const type = one(sp.type);
  const all = await db.select().from(schema.employees).orderBy(asc(schema.employees.empCode));
  const offices = await db.select().from(schema.offices).orderBy(asc(schema.offices.name));
  const officeName = new Map(offices.map((o) => [o.id, o.name]));
  const list = all.filter((e) =>
    (status === "all" || e.status === status) &&
    (!category || e.category === category) &&
    (!payroll || e.payrollStatus === payroll) &&
    (!office || (office === "none" ? !e.officeId : String(e.officeId) === office)) &&
    (!type || e.employmentType === type) &&
    (!q || [e.name, e.empCode, e.designation, e.department, e.phone, e.email].some((v) => v?.toLowerCase().includes(q))),
  );
  const filtered = q || category || payroll || office || type || status !== "active";

  return (
    <div>
      <PageHeader
        title="Employees"
        subtitle={`${list.length} of ${all.length} shown`}
        actions={<>
          <Link href="/employees/import" className="btn-secondary">Import from Excel</Link>
          <Link href="/employees/new" className="btn"><PlusIcon className="h-4 w-4" /> Add employee</Link>
        </>}
      />
      <form className="card mb-4 flex flex-wrap gap-3 p-4">
        <div className="relative grow basis-full lg:basis-56">
          <SearchIcon className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input className="input pl-9!" name="q" defaultValue={q} placeholder="Search name, code, phone…" aria-label="Search" />
        </div>
        <select className="input w-auto! grow sm:grow-0" name="category" defaultValue={category} aria-label="Category">
          <option value="">All categories</option>
          <option value="office_staff">Office staff</option>
          <option value="field_helper">Field helpers</option>
        </select>
        <select className="input w-auto! grow sm:grow-0" name="payroll" defaultValue={payroll} aria-label="Payroll">
          <option value="">On and off payroll</option>
          <option value="on_payroll">On payroll</option>
          <option value="off_payroll">Not on payroll</option>
        </select>
        {offices.length > 0 && (
          <select className="input w-auto! grow sm:grow-0" name="office" defaultValue={office} aria-label="Office">
            <option value="">All offices</option>
            {offices.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            <option value="none">No office set</option>
          </select>
        )}
        <select className="input w-auto! grow sm:grow-0" name="type" defaultValue={type} aria-label="Employment type">
          <option value="">Any employment type</option>
          {Object.entries(EMPLOYMENT_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select className="input w-auto! grow sm:grow-0" name="status" defaultValue={status} aria-label="Status">
          <option value="active">Working here</option>
          <option value="exited">Have left</option>
          <option value="all">Everyone</option>
        </select>
        <div className="flex gap-2">
          <button className="btn-secondary" type="submit">Filter</button>
          {filtered && <Link className="btn-secondary" href="/employees">Clear</Link>}
        </div>
      </form>
      <div className="card overflow-x-auto">
        {list.length === 0 ? (
          <EmptyState
            title={all.length ? "No one matches these filters" : "No employees yet"}
            action={!all.length && <Link href="/employees/new" className="btn">Add your first employee</Link>}
          >
            {all.length ? "Try a different search or clear the filters." : "Add office staff and field helpers to start tracking attendance and payroll."}
          </EmptyState>
        ) : (
          <table className="table">
            <thead>
              <tr><th>Employee</th><th>Work status</th><th>Payroll</th><th className="text-right">Monthly gross</th><th>Details</th></tr>
            </thead>
            <tbody>
              {list.map((e) => (
                <tr key={e.id}>
                  <td>
                    <Link href={`/employees/${e.id}`} className="group flex items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700">
                        {e.name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase()}
                      </span>
                      <span>
                        <span className="block font-medium text-slate-900 group-hover:text-brand-700">{e.name}</span>
                        <span className="block text-xs text-slate-500">{e.empCode}{e.designation ? ` · ${e.designation}` : ""}</span>
                      </span>
                    </Link>
                  </td>
                  <td>
                    <span className="block text-slate-800">{EMPLOYMENT_TYPES[e.employmentType as keyof typeof EMPLOYMENT_TYPES] ?? e.employmentType}<span className="text-slate-400">, </span>{categoryLabel(e.category).toLowerCase()}</span>
                    <span className="block text-xs text-slate-500">
                      {[e.officeId ? officeName.get(e.officeId) : null, WORK_MODES[e.workMode as keyof typeof WORK_MODES]].filter(Boolean).join(", ")}
                    </span>
                  </td>
                  <td>
                    {e.payrollStatus === "on_payroll"
                      ? <span className="badge bg-brand-50 text-brand-700">On payroll</span>
                      : <span className="badge bg-slate-100 text-slate-600">Not on payroll</span>}
                  </td>
                  <td className="text-right tabular-nums">{e.payrollStatus === "on_payroll" ? rupees(monthlyGross(e)) : "—"}</td>
                  <td>
                    {e.status === "exited" ? (
                      <span className="text-slate-500">Left{e.exitReason ? `: ${EXIT_REASONS[e.exitReason as ExitReason] ?? e.exitReason}` : ""}</span>
                    ) : (() => {
                      const n = missingDetails(e, esiLimit).length;
                      return n === 0
                        ? <span className="text-sm text-emerald-700">Complete</span>
                        : <Link href={`/employees/${e.id}`} className="badge bg-amber-50 text-amber-800 hover:bg-amber-100">{n} missing</Link>;
                    })()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
