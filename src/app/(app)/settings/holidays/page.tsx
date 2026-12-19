import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { requirePermission } from "@/lib/auth";
import { WEEKDAYS, weekday } from "@/lib/dates";
import { getStatutorySettings } from "@/lib/settings";
import { addHoliday, deleteHoliday, deleteOfficeHoliday, saveAttendancePeriod, saveWeeklyOff } from "../actions";
import { SettingsNav } from "../nav";

const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

export default async function Holidays({ searchParams }: PageProps<"/settings/holidays">) {
  await requirePermission("settings");
  const { error, ok } = await searchParams;
  const s = await getStatutorySettings();
  const all = await db.select().from(schema.holidays).orderBy(asc(schema.holidays.date));
  const offices = await db.select().from(schema.offices).orderBy(asc(schema.offices.name));
  const officeName = new Map(offices.map((o) => [o.id, o.name]));
  const officeList = await db.select().from(schema.officeHolidays).orderBy(asc(schema.officeHolidays.date));
  const list = [
    ...all.map((h) => ({ key: `c${h.id}`, id: h.id, date: h.date, name: h.name, office: null as string | null })),
    ...officeList.map((h) => ({ key: `o${h.id}`, id: h.id, date: h.date, name: h.name, office: officeName.get(h.officeId) ?? "Office" })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <div className="space-y-6">
      <SettingsNav active="/settings/holidays" />
      <Flash error={error} ok={ok} />
      <form action={saveWeeklyOff} className="card space-y-3 p-5">
        <h2 className="font-semibold">Weekly off</h2>
        <p className="text-sm text-slate-500">Weekly off days are not counted as working days for attendance or leave.</p>
        <div className="flex flex-wrap gap-4">
          {WEEKDAYS.map((d, i) => (
            <label key={d} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="weeklyOff" value={i} defaultChecked={s.weeklyOff.includes(i)} className="h-4 w-4 accent-brand-600" />
              {d}
            </label>
          ))}
        </div>
        <button className="btn-secondary" type="submit">Save weekly off</button>
      </form>

      <form action={saveAttendancePeriod} className="card space-y-3 p-5">
        <h2 className="font-semibold">Attendance period for salary</h2>
        <p className="text-sm text-slate-500">
          Salary is cut for absent days, half days and unpaid leave in this period. Choose the calendar month, or end the
          period earlier (for example on the 25th) so payroll can be done before the month ends. Days after the cut-off are
          counted in next month&rsquo;s salary.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="label" htmlFor="attendanceCutoffDay">Period</label>
            <select className="input" id="attendanceCutoffDay" name="attendanceCutoffDay" defaultValue={String(s.attendanceCutoffDay)}>
              <option value="0">Calendar month (1st to last day)</option>
              {Array.from({ length: 27 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>{ordinal(d + 1)} of last month to {ordinal(d)} of this month</option>
              ))}
            </select>
          </div>
          <button className="btn-secondary" type="submit">Save period</button>
        </div>
      </form>

      <section className="card space-y-4 p-5">
        <h2 className="font-semibold">Holidays</h2>
        <form action={addHoliday} className="flex flex-wrap items-end gap-2">
          <div>
            <label className="label" htmlFor="date">Date</label>
            <input className="input" id="date" name="date" type="date" required />
          </div>
          <div className="grow">
            <label className="label" htmlFor="name">Name</label>
            <input className="input" id="name" name="name" required placeholder="e.g. Kannada Rajyotsava" />
          </div>
          {offices.length > 0 && (
            <div>
              <label className="label" htmlFor="officeId">For</label>
              <select className="input" id="officeId" name="officeId" defaultValue="">
                <option value="">Every office</option>
                {offices.map((o) => <option key={o.id} value={o.id}>{o.name} only</option>)}
              </select>
            </div>
          )}
          <button className="btn" type="submit">Add holiday</button>
        </form>
        {list.length === 0 ? (
          <p className="text-sm text-slate-500">No holidays added yet.</p>
        ) : (
          <table className="table">
            <thead><tr><th>Date</th><th>Day</th><th>Name</th><th>Applies to</th><th></th></tr></thead>
            <tbody>
              {list.map((h) => (
                <tr key={h.key}>
                  <td className="tabular-nums">{new Date(`${h.date}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</td>
                  <td>{WEEKDAYS[weekday(h.date)]}</td>
                  <td>{h.name}</td>
                  <td className="text-slate-600">{h.office ?? "Every office"}</td>
                  <td className="text-right">
                    <form action={h.office ? deleteOfficeHoliday.bind(null, h.id) : deleteHoliday.bind(null, h.id)}><button className="text-sm text-red-700 hover:underline" type="submit">Remove</button></form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
