import Link from "next/link";
import { and, desc, eq, gte, isNull, lte, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { CalendarIcon, CheckIcon, ChevronRight, PlaneIcon, UsersIcon, WalletIcon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { TaskList } from "@/components/hiring/tasks";
import { loadTasks } from "@/lib/hiring/task-queries";
import { allowed } from "@/lib/auth";
import { requirePermission } from "@/lib/auth";
import { approvedLeaveDays, attendanceMarks, calendarContext } from "@/lib/attendance";
import { WEEKDAYS, todayIst, weekday } from "@/lib/dates";
import { financialYearOf } from "@/lib/payroll/engine";
import { periodLabel, rupees } from "@/lib/format";
import { getStatutorySettings, getTaxYear, missingRates } from "@/lib/settings";

export default async function Dashboard() {
  const session = await requirePermission("dashboard");

  const today = todayIst();
  const [ty, tm] = today.split("-").map(Number);
  const staff = await db.select().from(schema.employees);
  const active = staff.filter((e) => e.status === "active");
  const onPayroll = active.filter((e) => e.payrollStatus === "on_payroll");
  const ids = active.map((e) => e.id);

  const settings = await getStatutorySettings();
  const missing = missingRates(settings);
  const taxYear = await getTaxYear(financialYearOf(ty, tm));
  const holidayCount = (await db.select({ id: schema.holidays.id }).from(schema.holidays)
    .where(and(gte(schema.holidays.date, `${ty}-01-01`), lte(schema.holidays.date, `${ty}-12-31`)))).length;

  const pending = await db
    .select({ id: schema.leaveRequests.id, from: schema.leaveRequests.fromDate, to: schema.leaveRequests.toDate, days: schema.leaveRequests.days, name: schema.employees.name, type: schema.leaveTypes.name })
    .from(schema.leaveRequests)
    .innerJoin(schema.employees, eq(schema.leaveRequests.employeeId, schema.employees.id))
    .innerJoin(schema.leaveTypes, eq(schema.leaveRequests.leaveTypeId, schema.leaveTypes.id))
    .where(eq(schema.leaveRequests.status, "pending"))
    .orderBy(schema.leaveRequests.fromDate);

  // Hiring tasks for me or for anyone, due today or earlier (or with no date).
  const tasks = allowed(session, "hiring")
    ? (await loadTasks({ where: or(eq(schema.hiringTasks.assigneeUserId, session.userId), isNull(schema.hiringTasks.assigneeUserId)) }))
      .filter((t) => !t.dueDate || t.dueDate <= today)
    : [];

  const cal = await calendarContext(today, today);
  const leaveToday = await approvedLeaveDays(ids, today, today, cal.weeklyOff, cal.holidays);
  const marksToday = await attendanceMarks(ids, today, today);
  const onLeave = active.filter((e) => leaveToday.get(e.id)?.has(today));
  const absent = active.filter((e) => marksToday.get(e.id)?.get(today) === "absent");
  const holiday = cal.holidayNames.get(today);
  const off = cal.weeklyOff.includes(weekday(today));

  const [lastRun] = await db
    .select({
      id: schema.payrollRuns.id, year: schema.payrollRuns.year, month: schema.payrollRuns.month, status: schema.payrollRuns.status,
      net: sql<number>`coalesce(sum(${schema.payslips.net}), 0)::int`,
      count: sql<number>`count(${schema.payslips.id})::int`,
    })
    .from(schema.payrollRuns)
    .leftJoin(schema.payslips, eq(schema.payslips.runId, schema.payrollRuns.id))
    .groupBy(schema.payrollRuns.id)
    .orderBy(desc(schema.payrollRuns.year), desc(schema.payrollRuns.month))
    .limit(1);

  const setup = [
    { done: active.length > 0, label: "Add your employees", href: "/employees/new" },
    { done: missing.length === 0, label: "Enter PF, ESI and PT rates", href: "/settings" },
    { done: !!taxYear, label: "Enter this year's income-tax slabs", href: "/settings" },
    { done: holidayCount > 0, label: `Add ${ty} holidays`, href: "/settings/holidays" },
    { done: !!settings.verifiedBy, label: "Record your CA's check of the rates", href: "/settings" },
  ];
  const setupLeft = setup.filter((s) => !s.done).length;

  const stats = [
    { label: "Active staff", value: active.length, icon: UsersIcon, href: "/employees" },
    { label: "Field helpers", value: active.filter((e) => e.category === "field_helper").length, icon: UsersIcon, href: "/employees?category=field_helper" },
    { label: "On payroll", value: onPayroll.length, icon: WalletIcon, href: "/employees?payroll=on_payroll" },
    { label: "Leave requests", value: pending.length, icon: PlaneIcon, href: "/leave" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        subtitle={`${WEEKDAYS[weekday(today)]}, ${new Date(today).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}`}
        actions={<>
          <Link href="/attendance" className="btn-secondary">Mark attendance</Link>
          <Link href="/payroll" className="btn">Run payroll</Link>
        </>}
      />

      {setupLeft > 0 && (
        <section className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Finish setting up</h2>
            <span className="text-sm text-slate-500">{setup.length - setupLeft} of {setup.length} done</span>
          </div>
          <div className="mb-4 h-2 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-brand-500" style={{ width: `${((setup.length - setupLeft) / setup.length) * 100}%` }} />
          </div>
          <ul className="grid gap-2 sm:grid-cols-2">
            {setup.map((s) => (
              <li key={s.label}>
                <Link href={s.href} className={`flex items-center gap-3 rounded-lg border px-3 py-2 text-sm ${s.done ? "border-slate-100 text-slate-400 line-through" : "border-slate-200 hover:border-brand-200 hover:bg-brand-50"}`}>
                  <span className={`flex h-5 w-5 items-center justify-center rounded-full ${s.done ? "bg-brand-600 text-white" : "border border-slate-300"}`}>
                    {s.done && <CheckIcon className="h-3.5 w-3.5" />}
                  </span>
                  {s.label}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((s) => (
          <Link key={s.label} href={s.href} className="card group p-5 transition hover:border-brand-200 hover:shadow-sm">
            <div className="flex items-center justify-between">
              <span className="stat-label">{s.label}</span>
              <span className="rounded-lg bg-brand-50 p-2 text-brand-600"><s.icon className="h-4 w-4" /></span>
            </div>
            <div className="mt-3 text-3xl font-semibold tracking-tight">{s.value}</div>
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-semibold"><CalendarIcon className="h-5 w-5 text-brand-600" /> Today</h2>
            <Link href="/attendance" className="text-sm text-brand-700 hover:underline">Attendance register</Link>
          </div>
          {holiday || off ? (
            <p className="text-sm text-slate-600">{holiday ? `Holiday: ${holiday}` : "Weekly off"}</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-lg bg-emerald-50 p-4">
                <div className="text-xs font-medium text-emerald-700">Working</div>
                <div className="mt-1 text-2xl font-semibold text-emerald-800">{active.length - onLeave.length - absent.length}</div>
              </div>
              <div className="rounded-lg bg-sky-50 p-4">
                <div className="text-xs font-medium text-sky-700">On leave</div>
                <div className="mt-1 text-2xl font-semibold text-sky-800">{onLeave.length}</div>
                {onLeave.length > 0 && <div className="mt-1 truncate text-xs text-sky-700">{onLeave.map((e) => e.name).join(", ")}</div>}
              </div>
              <div className="rounded-lg bg-red-50 p-4">
                <div className="text-xs font-medium text-red-700">Marked absent</div>
                <div className="mt-1 text-2xl font-semibold text-red-800">{absent.length}</div>
                {absent.length > 0 && <div className="mt-1 truncate text-xs text-red-700">{absent.map((e) => e.name).join(", ")}</div>}
              </div>
            </div>
          )}
        </section>

        <section className="card p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-semibold"><WalletIcon className="h-5 w-5 text-brand-600" /> Payroll</h2>
            <Link href="/payroll" className="text-sm text-brand-700 hover:underline">All runs</Link>
          </div>
          {lastRun ? (
            <Link href={`/payroll/${lastRun.id}`} className="block rounded-lg border border-slate-200 p-4 hover:border-brand-200 hover:bg-brand-50/50">
              <div className="flex items-center justify-between">
                <span className="font-medium">{periodLabel(lastRun.year, lastRun.month)}</span>
                <span className={`badge ${lastRun.status === "finalized" ? "bg-brand-50 text-brand-700" : "bg-amber-50 text-amber-700"}`}>
                  {lastRun.status === "finalized" ? "Finalized" : "Draft"}
                </span>
              </div>
              <div className="mt-2 text-2xl font-semibold">{rupees(lastRun.net)}</div>
              <div className="text-xs text-slate-500">net pay · {lastRun.count} payslips</div>
            </Link>
          ) : (
            <p className="text-sm text-slate-500">No payroll runs yet.</p>
          )}
        </section>
      </div>

      {tasks.length > 0 && (
        <section className="card p-5">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-semibold"><CheckIcon className="h-5 w-5 text-brand-600" /> Hiring tasks for today</h2>
            <Link href="/hiring/tasks" className="text-sm text-brand-700 hover:underline">All tasks</Link>
          </div>
          <TaskList tasks={tasks.slice(0, 6)} back="/" />
        </section>
      )}

      <section className="card">
        <div className="flex items-center justify-between px-5 pt-5 pb-3">
          <h2 className="flex items-center gap-2 font-semibold"><PlaneIcon className="h-5 w-5 text-brand-600" /> Leave waiting for you</h2>
          <Link href="/leave" className="text-sm text-brand-700 hover:underline">Open leave</Link>
        </div>
        {pending.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-slate-500">You&apos;re all caught up.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {pending.slice(0, 5).map((p) => (
              <li key={p.id}>
                <Link href="/leave" className="flex items-center justify-between px-5 py-3 text-sm hover:bg-slate-50">
                  <span><span className="font-medium">{p.name}</span> · {p.type}</span>
                  <span className="flex items-center gap-2 text-slate-500">
                    {p.from}{p.to !== p.from ? ` to ${p.to}` : ""} ({p.days} d) <ChevronRight className="h-4 w-4" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
