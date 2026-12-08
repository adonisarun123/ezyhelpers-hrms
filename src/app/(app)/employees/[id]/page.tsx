import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { EmployeeForm } from "@/components/employee-form";
import { requireAdmin } from "@/lib/auth";
import { periodLabel, rupees } from "@/lib/format";
import { setPortalAccess, updateEmployee } from "../actions";

export default async function EditEmployee({ params, searchParams }: PageProps<"/employees/[id]">) {
  await requireAdmin();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const { error, ok } = await searchParams;
  const employee = await db.query.employees.findFirst({ where: eq(schema.employees.id, id) });
  if (!employee) notFound();
  const login = await db.query.users.findFirst({ where: eq(schema.users.employeeId, id) });
  const slips = await db
    .select({ id: schema.payslips.id, net: schema.payslips.net, year: schema.payrollRuns.year, month: schema.payrollRuns.month, status: schema.payrollRuns.status })
    .from(schema.payslips)
    .innerJoin(schema.payrollRuns, eq(schema.payslips.runId, schema.payrollRuns.id))
    .where(eq(schema.payslips.employeeId, id))
    .orderBy(desc(schema.payrollRuns.year), desc(schema.payrollRuns.month));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Link href="/employees" className="text-sm text-slate-500 hover:underline">← Employees</Link>
          <h1 className="text-2xl font-semibold">{employee.name}</h1>
          <p className="text-sm text-slate-500">{employee.empCode}</p>
        </div>
      </div>
      <Flash error={error} ok={ok} />
      <EmployeeForm employee={employee} action={updateEmployee.bind(null, id)} submitLabel="Save changes" />

      <section className="card space-y-4 p-5">
        <div>
          <h2 className="font-semibold">Self-service login</h2>
          <p className="text-sm text-slate-500">
            {login ? `Can sign in as ${login.email}. Set a new password below to reset it.` : "No login yet. Create one so this person can see their own payslips."}
          </p>
        </div>
        <form action={setPortalAccess.bind(null, id)} className="grid gap-3 sm:grid-cols-3 sm:items-end">
          <div>
            <label className="label" htmlFor="loginEmail">Login email</label>
            <input className="input" id="loginEmail" name="loginEmail" type="email" required
              defaultValue={login?.email ?? employee.email ?? ""} />
          </div>
          <div>
            <label className="label" htmlFor="loginPassword">Password (8+ characters)</label>
            <input className="input" id="loginPassword" name="loginPassword" type="password" minLength={8} required />
          </div>
          <button className="btn-secondary" type="submit">{login ? "Update login" : "Create login"}</button>
        </form>
      </section>

      <section className="card p-5">
        <h2 className="mb-3 font-semibold">Payslips</h2>
        {slips.length === 0 ? (
          <p className="text-sm text-slate-500">No payslips yet.</p>
        ) : (
          <table className="table">
            <thead><tr><th>Period</th><th>Net pay</th><th>Run</th><th></th></tr></thead>
            <tbody>
              {slips.map((s) => (
                <tr key={s.id}>
                  <td>{periodLabel(s.year, s.month)}</td>
                  <td>{rupees(s.net)}</td>
                  <td>{s.status === "finalized" ? "Finalized" : "Draft"}</td>
                  <td className="text-right"><a className="text-brand-700 hover:underline" href={`/payslips/${s.id}/pdf`}>PDF</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
