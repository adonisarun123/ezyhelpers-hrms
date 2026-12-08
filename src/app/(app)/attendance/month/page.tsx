import Link from "next/link";
import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/auth";
import { monthSummaries } from "@/lib/attendance";
import { monthBounds } from "@/lib/dates";
import { categoryLabel, num1, periodLabel } from "@/lib/format";

export default async function MonthSummaryPage({ searchParams }: PageProps<"/attendance/month">) {
  await requirePermission("attendance");
  const sp = await searchParams;
  const m = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : new Date().toISOString().slice(0, 7);
  const [year, month] = m.split("-").map(Number);
  const { first, last } = monthBounds(year, month);
  const staff = (await db.select().from(schema.employees).orderBy(asc(schema.employees.empCode)))
    .filter((e) => (!e.dateOfJoining || e.dateOfJoining <= last) && (!e.dateOfExit || e.dateOfExit >= first));
  const sums = await monthSummaries(staff, year, month);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/attendance" className="text-sm text-slate-500 hover:underline">← Attendance</Link>
        <h1 className="text-2xl font-semibold">Attendance summary, {periodLabel(year, month)}</h1>
        <p className="text-sm text-slate-500">
          Loss of pay = absent days + half of half days + unpaid leave + days before joining or after exit.
          Payroll can load these figures with &quot;Load LOP from attendance and leave&quot;.
        </p>
      </div>
      <form className="flex items-end gap-2">
        <div>
          <label className="label" htmlFor="month">Month</label>
          <input className="input" id="month" name="month" type="month" defaultValue={m} />
        </div>
        <button className="btn-secondary" type="submit">Show</button>
      </form>
      <div className="card overflow-x-auto">
        <table className="table whitespace-nowrap">
          <thead>
            <tr>
              <th>Employee</th><th className="text-right">Present</th><th className="text-right">Absent</th>
              <th className="text-right">Half days</th><th className="text-right">Paid leave</th><th className="text-right">Unpaid leave</th>
              <th className="text-right">Holidays</th><th className="text-right">Weekly off</th><th className="text-right">LOP days</th>
            </tr>
          </thead>
          <tbody>
            {staff.map((e) => {
              const s = sums.get(e.id)!;
              return (
                <tr key={e.id}>
                  <td><div className="font-medium">{e.name}</div><div className="text-xs text-slate-500">{e.empCode} · {categoryLabel(e.category)}</div></td>
                  <td className="text-right">{num1(s.present)}</td>
                  <td className="text-right">{s.absent}</td>
                  <td className="text-right">{s.halfDays}</td>
                  <td className="text-right">{num1(s.paidLeave)}</td>
                  <td className="text-right">{num1(s.unpaidLeave)}</td>
                  <td className="text-right">{s.holidays}</td>
                  <td className="text-right">{s.weeklyOffs}</td>
                  <td className="text-right font-semibold">{num1(s.lop)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
