import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { requirePermission } from "@/lib/auth";
import { approvedLeaveDays, attendanceMarks, calendarContext } from "@/lib/attendance";
import { categoryLabel } from "@/lib/format";
import { permissionsOn } from "@/lib/leave";
import { WEEKDAYS, isIsoDate, iso, parseIso, todayIst, weekday } from "@/lib/dates";
import { saveDay } from "./actions";
import { SubmitButton } from "@/components/submit-button";

export default async function AttendancePage({ searchParams }: PageProps<"/attendance">) {
  await requirePermission("attendance");
  const sp = await searchParams;
  const date = isIsoDate(sp.date) ? sp.date : todayIst();
  const shift = (n: number) => iso(new Date(parseIso(date).getTime() + n * 86400000));
  const staff = (await db.select().from(schema.employees).where(eq(schema.employees.status, "active")).orderBy(asc(schema.employees.empCode)))
    .filter((e) => (!e.dateOfJoining || e.dateOfJoining <= date) && (!e.dateOfExit || e.dateOfExit >= date));
  const ids = staff.map((e) => e.id);
  const cal = await calendarContext(date, date);
  const leaves = await approvedLeaveDays(ids, date, date, cal.weeklyOff, cal.holidays);
  const marks = await attendanceMarks(ids, date, date);
  const perms = await permissionsOn(ids, date);
  const times = new Map((await db.select().from(schema.attendance).where(eq(schema.attendance.date, date)))
    .filter((a) => a.checkInAt).map((a) => [a.employeeId, a]));
  const t = (d: Date | null) => d ? d.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" }) : "—";
  const holiday = cal.holidayNames.get(date);
  const weeklyOff = cal.weeklyOff.includes(weekday(date));
  const month = date.slice(0, 7);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Attendance</h1>
          <p className="text-sm text-slate-500">Unmarked working days count as present. Approved leave and staff check-ins fill in automatically.</p>
        </div>
        <Link className="btn-secondary" href={`/attendance/month?month=${month}`}>Monthly summary</Link>
      </div>
      <Flash error={sp.error} ok={sp.ok} />
      <div className="flex flex-wrap items-end gap-2">
        <Link className="btn-secondary" href={`/attendance?date=${shift(-1)}`}>← Previous day</Link>
        <form className="flex items-end gap-2">
          <div>
            <label className="label" htmlFor="date">Date</label>
            <input className="input" id="date" name="date" type="date" defaultValue={date} />
          </div>
          <button className="btn-secondary" type="submit">Go</button>
        </form>
        <Link className="btn-secondary" href={`/attendance?date=${shift(1)}`}>Next day →</Link>
      </div>
      <p className="text-lg font-medium">
        {WEEKDAYS[weekday(date)]}, {date}
        {holiday && <span className="badge ml-2 bg-sky-50 text-sky-700">Holiday: {holiday}</span>}
        {weeklyOff && <span className="badge ml-2 bg-slate-100 text-slate-600">Weekly off</span>}
      </p>
      <form action={saveDay.bind(null, date)} className="space-y-3">
        <div className="card overflow-x-auto">
          <table className="table">
            <thead><tr><th>Employee</th><th>Category</th><th>Status</th><th>Self check-in</th></tr></thead>
            <tbody>
              {staff.length === 0 && <tr><td colSpan={4} className="py-8 text-center text-slate-500">No active staff on this date.</td></tr>}
              {staff.map((e) => {
                const leave = leaves.get(e.id)?.get(date);
                const mark = marks.get(e.id)?.get(date) ?? "";
                return (
                  <tr key={e.id}>
                    <td><div className="font-medium">{e.name}</div><div className="text-xs text-slate-500">{e.empCode}</div></td>
                    <td>{categoryLabel(e.category)}</td>
                    <td>
                      {leave ? (
                        <span className={`badge ${leave.paid ? "bg-brand-50 text-brand-700" : "bg-amber-50 text-amber-700"}`}>
                          On {leave.halfDay ? `half-day${leave.part === "first" ? " (morning)" : leave.part === "second" ? " (afternoon)" : ""} ` : ""}leave ({leave.code}{leave.paid ? "" : ", unpaid"})
                        </span>
                      ) : (
                        <select className="input max-w-48" name={`st_${e.id}`} defaultValue={mark}>
                          <option value="">{holiday || weeklyOff ? "Not marked (off)" : "Not marked (present)"}</option>
                          <option value="present">Present</option>
                          <option value="absent">Absent</option>
                          <option value="half_day">Half day</option>
                        </select>
                      )}
                      {perms.get(e.id) && <div className="mt-1"><span className="badge bg-sky-50 text-sky-700">Permission {perms.get(e.id)}</span></div>}
                    </td>
                    <td className="text-sm text-slate-600">
                      {times.get(e.id) ? <>In {t(times.get(e.id)!.checkInAt)} · Out {t(times.get(e.id)!.checkOutAt)}</> : <span className="text-slate-400">—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {staff.length > 0 && <SubmitButton pendingText="Saving…">Save attendance</SubmitButton>}
      </form>
    </div>
  );
}
