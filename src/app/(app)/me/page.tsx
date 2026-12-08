import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { SubmitButton } from "@/components/submit-button";
import { requirePermission } from "@/lib/auth";
import { approvedLeaveDays, calendarContext } from "@/lib/attendance";
import { todayIst, weekday } from "@/lib/dates";
import { categoryLabel, periodLabel, rupees } from "@/lib/format";
import { checkIn, checkOut } from "./actions";

const time = (d: Date | null) =>
  d ? d.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" }) : null;

async function TodayCard({ employeeId }: { employeeId: number }) {
  const date = todayIst();
  const [row, cal] = await Promise.all([
    db.query.attendance.findFirst({ where: and(eq(schema.attendance.employeeId, employeeId), eq(schema.attendance.date, date)) }),
    calendarContext(date, date),
  ]);
  const leave = (await approvedLeaveDays([employeeId], date, date, cal.weeklyOff, cal.holidays)).get(employeeId)?.get(date);
  const holiday = cal.holidayNames.get(date);
  const off = cal.weeklyOff.includes(weekday(date));
  const label = new Date(`${date}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  let note: string | null = null;
  if (leave && !leave.halfDay) note = `You are on leave today (${leave.code}).`;
  else if (holiday) note = `Today is a holiday: ${holiday}.`;
  else if (off) note = "Today is your weekly off.";

  return (
    <section className="card flex flex-wrap items-center justify-between gap-4 p-5">
      <div>
        <div className="text-sm text-slate-500">{label}</div>
        {row?.checkInAt ? (
          <div className="mt-1 text-lg font-semibold">
            Checked in at {time(row.checkInAt)}{row.checkOutAt && <>, out at {time(row.checkOutAt)}</>}
          </div>
        ) : (
          <div className="mt-1 text-lg font-semibold">{note ?? "You haven't checked in yet"}</div>
        )}
        {note && row?.checkInAt && <div className="text-sm text-slate-500">{note}</div>}
      </div>
      {!row?.checkInAt ? (
        <form action={checkIn}><SubmitButton className="btn px-6 py-3 text-base" pendingText="Checking in…">Check in</SubmitButton></form>
      ) : !row.checkOutAt ? (
        <form action={checkOut}><SubmitButton className="btn-secondary px-6 py-3 text-base" pendingText="Checking out…">Check out</SubmitButton></form>
      ) : (
        <span className="badge bg-brand-50 text-brand-700">Done for today</span>
      )}
    </section>
  );
}

export default async function MyPayslips({ searchParams }: PageProps<"/me">) {
  const { error, ok } = await searchParams;
  const session = await requirePermission("self");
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
      <Flash error={error} ok={ok} />
      {employee && employee.status === "active" && <TodayCard employeeId={employee.id} />}
      <h2 className="font-semibold">My payslips</h2>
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
