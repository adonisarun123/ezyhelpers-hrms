import Link from "next/link";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { LeaveList } from "@/components/leave-list";
import { PermissionList } from "@/components/permission-list";
import { permissionRows, permissionsOn } from "@/lib/leave";
import { EmptyState, PageHeader } from "@/components/page-header";
import { requirePermission } from "@/lib/auth";
import { approvedLeaveDays, attendanceMarks, calendarContext } from "@/lib/attendance";
import { WEEKDAYS, isIsoDate, iso, parseIso, todayIst, weekday } from "@/lib/dates";
import { teamIds } from "@/lib/team";

const MARK: Record<string, [string, string]> = {
  present: ["Present", "bg-brand-50 text-brand-700"],
  absent: ["Absent", "bg-red-50 text-red-700"],
  half_day: ["Half day", "bg-amber-50 text-amber-700"],
};

/** A manager's own team: leave waiting for them, and who is in today. */
export default async function Team({ searchParams }: PageProps<"/team">) {
  const session = await requirePermission("team");
  const sp = await searchParams;
  const date = isIsoDate(sp.date) ? sp.date : todayIst();
  const shift = (n: number) => iso(new Date(parseIso(date).getTime() + n * 86400000));
  const ids = (await teamIds(session.userId)).filter((id) => id !== session.employeeId);

  if (!ids.length) {
    return (
      <div>
        <PageHeader title="My team" />
        <div className="card"><EmptyState title="No one in your team yet">Ask an admin to add your team members under Settings, Users and roles.</EmptyState></div>
      </div>
    );
  }

  const members = await db.select().from(schema.employees)
    .where(and(inArray(schema.employees.id, ids), eq(schema.employees.status, "active"))).orderBy(asc(schema.employees.name));
  const leaveCols = { r: schema.leaveRequests, typeName: schema.leaveTypes.name, empName: schema.employees.name, empCode: schema.employees.empCode };
  const joined = () => db.select(leaveCols).from(schema.leaveRequests)
    .innerJoin(schema.leaveTypes, eq(schema.leaveRequests.leaveTypeId, schema.leaveTypes.id))
    .innerJoin(schema.employees, eq(schema.leaveRequests.employeeId, schema.employees.id));
  const [pending, recent, cal, marks, checkins] = await Promise.all([
    joined().where(and(inArray(schema.leaveRequests.employeeId, ids), eq(schema.leaveRequests.status, "pending"))).orderBy(asc(schema.leaveRequests.fromDate)),
    joined().where(and(inArray(schema.leaveRequests.employeeId, ids), inArray(schema.leaveRequests.status, ["approved", "rejected", "cancelled"])))
      .orderBy(desc(schema.leaveRequests.createdAt)).limit(15),
    calendarContext(date, date),
    attendanceMarks(ids, date, date),
    db.select().from(schema.attendance).where(and(inArray(schema.attendance.employeeId, ids), eq(schema.attendance.date, date))),
  ]);
  const leaves = await approvedLeaveDays(ids, date, date, cal.weeklyOff, cal.holidays);
  const pendingPerm = await permissionRows(and(inArray(schema.permissionRequests.employeeId, ids), eq(schema.permissionRequests.status, "pending")), { oldestFirst: true });
  const perms = await permissionsOn(ids, date);
  const times = new Map(checkins.filter((a) => a.checkInAt).map((a) => [a.employeeId, a]));
  const t = (d: Date | null) => d ? d.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" }) : "—";
  const holiday = cal.holidayNames.get(date);
  const off = cal.weeklyOff.includes(weekday(date));

  return (
    <div className="space-y-8">
      <PageHeader title="My team" subtitle={`${members.length} people. Approve their leave and permissions, and see who is in.`} />
      <Flash error={sp.error} ok={sp.ok} />

      <section className="space-y-3">
        <h2 className="font-semibold">Leave waiting for you ({pending.length})</h2>
        <div className="card p-3"><LeaveList rows={pending} mode="team" /></div>
      </section>

      {pendingPerm.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">Permissions waiting for you ({pendingPerm.length})</h2>
          <div className="card p-3"><PermissionList rows={pendingPerm} mode="team" /></div>
        </section>
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">
            {WEEKDAYS[weekday(date)]}, {date}
            {holiday && <span className="badge ml-2 bg-sky-50 text-sky-700">Holiday: {holiday}</span>}
            {off && <span className="badge ml-2 bg-slate-100 text-slate-600">Weekly off</span>}
          </h2>
          <div className="flex gap-2 text-sm">
            <Link className="btn-secondary" href={`/team?date=${shift(-1)}`}>← Previous</Link>
            {date !== todayIst() && <Link className="btn-secondary" href="/team">Today</Link>}
            <Link className="btn-secondary" href={`/team?date=${shift(1)}`}>Next →</Link>
          </div>
        </div>
        <div className="card overflow-x-auto">
          <table className="table whitespace-nowrap">
            <thead><tr><th>Employee</th><th>Status</th><th>Self check-in</th></tr></thead>
            <tbody>
              {members.map((e) => {
                const leave = leaves.get(e.id)?.get(date);
                const mark = marks.get(e.id)?.get(date);
                const a = times.get(e.id);
                return (
                  <tr key={e.id}>
                    <td><div className="font-medium">{e.name}</div><div className="text-xs text-slate-500">{e.empCode}{e.designation ? ` · ${e.designation}` : ""}</div></td>
                    <td>
                      {leave ? <span className="badge bg-amber-50 text-amber-700">On {leave.halfDay ? `half-day${leave.part === "first" ? " (morning)" : leave.part === "second" ? " (afternoon)" : ""} ` : ""}leave ({leave.code})</span>
                        : mark ? <span className={`badge ${MARK[mark][1]}`}>{MARK[mark][0]}</span>
                        : <span className="text-sm text-slate-500">{holiday || off ? "Off" : "Not marked"}</span>}
                      {perms.get(e.id) && <span className="badge ml-2 bg-sky-50 text-sky-700">Permission {perms.get(e.id)}</span>}
                    </td>
                    <td className="text-sm text-slate-600">{a ? <>In {t(a.checkInAt)} · Out {t(a.checkOutAt)}</> : <span className="text-slate-400">—</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Recent decisions</h2>
        <div className="card p-3"><LeaveList rows={recent} mode="team" /></div>
      </section>
    </div>
  );
}
