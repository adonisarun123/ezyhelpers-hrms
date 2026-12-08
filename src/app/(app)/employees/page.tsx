import Link from "next/link";
import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { categoryLabel, rupees } from "@/lib/format";

export default async function Employees({ searchParams }: PageProps<"/employees">) {
  await requireAdmin();
  const { show } = await searchParams;
  const all = await db.select().from(schema.employees).orderBy(asc(schema.employees.empCode));
  const list = show === "all" ? all : all.filter((e) => e.status === "active");
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Employees</h1>
          <p className="text-sm text-slate-500">
            {list.length} shown ·{" "}
            {show === "all" ? <Link className="hover:underline" href="/employees">Active only</Link>
              : <Link className="hover:underline" href="/employees?show=all">Include exited</Link>}
          </p>
        </div>
        <Link href="/employees/new" className="btn">Add employee</Link>
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead>
            <tr><th>Code</th><th>Name</th><th>Category</th><th>Payroll</th><th>Monthly gross</th><th>Status</th></tr>
          </thead>
          <tbody>
            {list.length === 0 && (
              <tr><td colSpan={6} className="py-8 text-center text-slate-500">No employees yet.</td></tr>
            )}
            {list.map((e) => (
              <tr key={e.id} className="hover:bg-slate-50">
                <td className="font-mono text-xs">{e.empCode}</td>
                <td><Link className="font-medium text-brand-700 hover:underline" href={`/employees/${e.id}`}>{e.name}</Link>
                  {e.designation && <div className="text-xs text-slate-500">{e.designation}</div>}</td>
                <td>{categoryLabel(e.category)}</td>
                <td>
                  {e.payrollStatus === "on_payroll"
                    ? <span className="badge bg-brand-50 text-brand-700">On payroll</span>
                    : <span className="badge bg-slate-100 text-slate-600">Not on payroll</span>}
                </td>
                <td>{e.payrollStatus === "on_payroll" ? rupees(e.basic + e.hra + e.special) : "—"}</td>
                <td>{e.status === "active" ? "Active" : "Exited"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
