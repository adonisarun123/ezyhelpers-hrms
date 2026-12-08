import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { requirePermission } from "@/lib/auth";
import { WEEKDAYS, weekday } from "@/lib/dates";
import { getStatutorySettings } from "@/lib/settings";
import { addHoliday, deleteHoliday, saveWeeklyOff } from "../actions";
import { SettingsNav } from "../nav";

export default async function Holidays({ searchParams }: PageProps<"/settings/holidays">) {
  await requirePermission("settings");
  const { error, ok } = await searchParams;
  const s = await getStatutorySettings();
  const list = await db.select().from(schema.holidays).orderBy(asc(schema.holidays.date));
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
          <button className="btn" type="submit">Add holiday</button>
        </form>
        {list.length === 0 ? (
          <p className="text-sm text-slate-500">No holidays added yet.</p>
        ) : (
          <table className="table">
            <thead><tr><th>Date</th><th>Day</th><th>Name</th><th></th></tr></thead>
            <tbody>
              {list.map((h) => (
                <tr key={h.id}>
                  <td>{h.date}</td>
                  <td>{WEEKDAYS[weekday(h.date)]}</td>
                  <td>{h.name}</td>
                  <td className="text-right">
                    <form action={deleteHoliday.bind(null, h.id)}><button className="text-sm text-red-700 hover:underline" type="submit">Remove</button></form>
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
