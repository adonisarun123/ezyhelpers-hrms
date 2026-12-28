import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { SubmitButton } from "@/components/submit-button";
import { requirePermission } from "@/lib/auth";
import { approvedLeaveDays, calendarContext, personMonth } from "@/lib/attendance";
import { AttendanceRibbon, MonthNumbers } from "@/components/attendance-ribbon";
import { EMPLOYMENT_TYPES, WORK_MODES } from "@/lib/employee-schema";
import { todayIst, weekday } from "@/lib/dates";
import { labelsFor, replyState, whenText } from "@/lib/events/rules";
import { eventsForEmployee, eventToken } from "@/lib/events/service";
import { categoryLabel, periodLabel, rupees } from "@/lib/format";
import { checkIn, checkOut } from "./actions";

const time = (d: Date | null) =>
  d ? d.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" }) : null;

async function TodayCard({ employeeId, officeId }: { employeeId: number; officeId: number | null }) {
  const date = todayIst();
  const [row, cal] = await Promise.all([
    db.query.attendance.findFirst({ where: and(eq(schema.attendance.employeeId, employeeId), eq(schema.attendance.date, date)) }),
    calendarContext(date, date),
  ]);
  const leave = (await approvedLeaveDays([employeeId], date, date, cal.weeklyOff, cal.holidaysFor(officeId))).get(employeeId)?.get(date);
  const holiday = cal.holidayName(officeId, date);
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

/** Events HR has announced, with this person's reply. Shows nothing when there are none. */
async function EventsCard({ employee }: { employee: { id: number; officeId: number | null } }) {
  const events = await eventsForEmployee(employee);
  if (!events.length) return null;
  return (
    <section className="card p-5">
      <h2 className="font-semibold">Events</h2>
      <ul className="mt-2 divide-y divide-slate-100">
        {events.map(({ e, reply }) => {
          const open = replyState(e) === "open";
          return (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-3 last:pb-0">
              <div className="min-w-0">
                <div className="font-medium text-slate-900">{e.title}</div>
                <div className="text-sm text-slate-500">{[whenText(e) || "Date to be announced", e.place].filter(Boolean).join(" · ")}</div>
                {reply && <div className="text-sm text-slate-700">Your reply: {labelsFor(e.choices, reply.choiceIds)}</div>}
              </div>
              <Link href={`/e/${eventToken(e)}`} className={open && !reply ? "btn" : "btn-secondary"}>{!open ? "View" : reply ? "View or change" : "Reply"}</Link>
            </li>
          );
        })}
      </ul>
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
  const today = todayIst();
  const [ty, tm] = today.split("-").map(Number);
  const [month, office, manager] = employee ? await Promise.all([
    personMonth(employee, ty, tm, today),
    employee.officeId ? db.query.offices.findFirst({ where: eq(schema.offices.id, employee.officeId) }) : null,
    employee.reportingManagerId ? db.query.employees.findFirst({ where: eq(schema.employees.id, employee.reportingManagerId) }) : null,
  ]) : [null, null, null];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{employee ? employee.name : "My payslips"}</h1>
        {employee && <p className="text-sm text-slate-500">{[employee.designation, categoryLabel(employee.category), employee.empCode].filter(Boolean).join(", ")}</p>}
      </div>
      <Flash error={error} ok={ok} />
      {employee && employee.status === "active" && <TodayCard employeeId={employee.id} officeId={employee.officeId} />}
      {employee && employee.status === "active" && <EventsCard employee={employee} />}
      {employee && (
        <section className="card p-5">
          <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
            {([
              ["Employment", `${EMPLOYMENT_TYPES[employee.employmentType as keyof typeof EMPLOYMENT_TYPES] ?? employee.employmentType}${employee.employmentType === "probation" && employee.probationEndDate ? ` until ${employee.probationEndDate.split("-").reverse().join("-")}` : ""}`],
              ["Works", WORK_MODES[employee.workMode as keyof typeof WORK_MODES] ?? employee.workMode],
              ["Office", office?.name ?? "Not set"],
              ["Reports to", manager?.name ?? "Not set"],
            ] as [string, string][]).map(([k, v]) => (
              <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="mt-0.5 font-medium text-slate-900">{v}</dd></div>
            ))}
          </dl>
          {month && (
            <div className="mt-5 border-t border-slate-100 pt-5">
              <h2 className="mb-3 font-semibold">My attendance, {periodLabel(ty, tm)}</h2>
              <AttendanceRibbon days={month.days} today={today} />
              {month.summary && <div className="mt-4"><MonthNumbers s={month.summary} /></div>}
            </div>
          )}
        </section>
      )}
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
