import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireSession } from "@/lib/auth";
import { categoryLabel, periodLabel, rupees } from "@/lib/format";

export default async function MyPayslips() {
  const session = await requireSession();
  const employee = session.employeeId
    ? await db.query.employees.findFirst({ where: eq(schema.employees.id, session.employeeId) })
    : null;
  const slips = employee
    ? await db
        .select({ id: schema.payslips.id, gross: schema.payslips.gross, net: schema.payslips.net, year: schema.payrollRuns.year, month: schema.payrollRuns.month })
        .from(schema.payslips)
        .innerJoin(schema.payrollRuns, eq(schema.payslips.runId, schema.payrollRuns.id))
        .where(and(eq(schema.payslips.employeeId, employee.id), eq(schema.payrollRuns.status, "finalized")))
        .orderBy(desc(schema.payrollRuns.year), desc(schema.payrollRuns.month))
    : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{employee ? employee.name : "My payslips"}</h1>
        {employee && <p className="text-sm text-slate-500">{employee.empCode} · {categoryLabel(employee.category)}{employee.designation ? ` · ${employee.designation}` : ""}</p>}
      </div>
      {!employee ? (
        <p className="text-sm text-slate-500">This login is not linked to an employee record.</p>
      ) : employee.payrollStatus !== "on_payroll" ? (
        <p className="card p-5 text-sm text-slate-600">You are not on payroll, so there are no salary slips for you here.</p>
      ) : (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead><tr><th>Month</th><th>Gross</th><th>Net pay</th><th></th></tr></thead>
            <tbody>
              {slips.length === 0 && <tr><td colSpan={4} className="py-8 text-center text-slate-500">No payslips yet.</td></tr>}
              {slips.map((s) => (
                <tr key={s.id}>
                  <td>{periodLabel(s.year, s.month)}</td>
                  <td>{rupees(s.gross)}</td>
                  <td className="font-semibold">{rupees(s.net)}</td>
                  <td className="text-right"><a className="text-brand-700 hover:underline" href={`/payslips/${s.id}/pdf`}>Download PDF</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
