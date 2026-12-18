import Link from "next/link";
import { and, asc, desc, eq, gte, isNull, lte, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Employee } from "@/db/schema";
import { CheckIcon, ChevronRight } from "@/components/icons";
import { TaskList } from "@/components/hiring/tasks";
import { loadTasks } from "@/lib/hiring/task-queries";
import { allowed, requirePermission } from "@/lib/auth";
import { approvedLeaveDays, attendanceMarks, calendarContext } from "@/lib/attendance";
import { timeLabel } from "@/lib/permission-calc";
import { WEEKDAYS, iso, parseIso, todayIst, weekday } from "@/lib/dates";
import { financialYearOf } from "@/lib/payroll/engine";
import { periodLabel, rupees } from "@/lib/format";
import { getStatutorySettings, getTaxYear, missingRates } from "@/lib/settings";
import { upcomingCelebrations, whenLabel } from "@/lib/celebrations";
import { EMPLOYMENT_TYPES } from "@/lib/employee-schema";

const initials = (n: string) => n.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
const shortDate = (d: string) => parseIso(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

function Person({ e, note, tone, office }: { e: Employee; note?: string; tone: "red" | "amber" | "sky"; office?: string }) {
  const ring = { red: "bg-red-100 text-red-800", amber: "bg-amber-100 text-amber-900", sky: "bg-brand-100 text-brand-800" }[tone];
  return (
    <li>
      <Link href={`/employees/${e.id}`} className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-slate-50">
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${ring}`}>{initials(e.name)}</span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-slate-900">{e.name}</span>
          <span className="block truncate text-xs text-slate-500">{[note, e.designation, office].filter(Boolean).join(", ")}</span>
        </span>
      </Link>
    </li>
  );
}

export default async function Dashboard({ searchParams }: PageProps<"/">) {
  const session = await requirePermission("dashboard");
  const sp = await searchParams;
  const officeParam = Array.isArray(sp.office) ? sp.office[0] : sp.office;

  const today = todayIst();
  const [ty, tm] = today.split("-").map(Number);
  const offices = await db.select().from(schema.offices).where(eq(schema.offices.active, true)).orderBy(asc(schema.offices.name));
  const officeName = new Map(offices.map((o) => [o.id, o.name]));
  const officeId = officeParam && officeName.has(Number(officeParam)) ? Number(officeParam) : null;

  const staff = await db.select().from(schema.employees);
  const activeAll = staff.filter((e) => e.status === "active");
  const active = officeId ? activeAll.filter((e) => e.officeId === officeId) : activeAll;
  const ids = active.map((e) => e.id);
  const inOffice = new Set(ids);

  const settings = await getStatutorySettings();
  const missing = missingRates(settings);
  const taxYear = await getTaxYear(financialYearOf(ty, tm));
  const holidayCount = (await db.select({ id: schema.holidays.id }).from(schema.holidays)
    .where(and(gte(schema.holidays.date, `${ty}-01-01`), lte(schema.holidays.date, `${ty}-12-31`)))).length;

  const pending = (await db
    .select({ id: schema.leaveRequests.id, employeeId: schema.leaveRequests.employeeId, from: schema.leaveRequests.fromDate, to: schema.leaveRequests.toDate, days: schema.leaveRequests.days, name: schema.employees.name, type: schema.leaveTypes.name })
    .from(schema.leaveRequests)
    .innerJoin(schema.employees, eq(schema.leaveRequests.employeeId, schema.employees.id))
    .innerJoin(schema.leaveTypes, eq(schema.leaveRequests.leaveTypeId, schema.leaveTypes.id))
    .where(eq(schema.leaveRequests.status, "pending"))
    .orderBy(schema.leaveRequests.fromDate)).filter((p) => !officeId || inOffice.has(p.employeeId));
  const pendingPerm = (await db
    .select({ id: schema.permissionRequests.id, employeeId: schema.permissionRequests.employeeId, date: schema.permissionRequests.date, start: schema.permissionRequests.startTime, end: schema.permissionRequests.endTime, name: schema.employees.name })
    .from(schema.permissionRequests)
    .innerJoin(schema.employees, eq(schema.permissionRequests.employeeId, schema.employees.id))
    .where(eq(schema.permissionRequests.status, "pending"))
    .orderBy(schema.permissionRequests.date)).filter((p) => !officeId || inOffice.has(p.employeeId));

  // Hiring tasks for me or for anyone, due today or earlier (or with no date).
  const tasks = allowed(session, "hiring")
    ? (await loadTasks({ where: or(eq(schema.hiringTasks.assigneeUserId, session.userId), isNull(schema.hiringTasks.assigneeUserId)) }))
      .filter((t) => !t.dueDate || t.dueDate <= today)
    : [];

  // Who is in today. Unmarked working days count as present, as in payroll.
  const cal = await calendarContext(today, today);
  const officeOf = new Map(active.map((e) => [e.id, e.officeId]));
  const leaveToday = await approvedLeaveDays(ids, today, today, cal.weeklyOff, (id) => cal.holidaysFor(officeOf.get(id)));
  const marksToday = await attendanceMarks(ids, today, today);
  const employed = active.filter((e) => (!e.dateOfJoining || e.dateOfJoining <= today) && (!e.dateOfExit || e.dateOfExit >= today));
  const off = cal.weeklyOff.includes(weekday(today));
  const onHoliday = employed.filter((e) => cal.holidaysFor(e.officeId).has(today));
  const working = employed.filter((e) => !onHoliday.includes(e));
  const onLeave = working.filter((e) => leaveToday.get(e.id)?.has(today));
  const absent = working.filter((e) => !leaveToday.get(e.id)?.has(today) && marksToday.get(e.id)?.get(today) === "absent");
  const halfDay = working.filter((e) => !leaveToday.get(e.id)?.has(today) && marksToday.get(e.id)?.get(today) === "half_day");
  const marked = working.filter((e) => marksToday.get(e.id)?.has(today)).length;
  const inToday = working.length - onLeave.length - absent.length;
  const leaveCode = (id: number) => leaveToday.get(id)?.get(today)?.code;
  const holidayName = onHoliday.length ? cal.holidayName(onHoliday[0].officeId, today) : undefined;

  // Yesterday's absentees, so a missed day doesn't go unnoticed.
  const yesterday = iso(new Date(parseIso(today).getTime() - 86400000));
  const absentYesterday = (await attendanceMarks(ids, yesterday, yesterday));
  const absentYesterdayList = active.filter((e) => absentYesterday.get(e.id)?.get(yesterday) === "absent");

  const celebrations = upcomingCelebrations(active, today, 14);
  const in30 = iso(new Date(parseIso(today).getTime() + 30 * 86400000));
  const probation = active.filter((e) => e.employmentType === "probation" && e.probationEndDate && e.probationEndDate <= in30)
    .sort((a, b) => a.probationEndDate!.localeCompare(b.probationEndDate!));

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
    { done: activeAll.length > 0, label: "Add your employees", href: "/employees/new" },
    { done: offices.length > 0, label: "Add your offices", href: "/settings/offices" },
    { done: missing.length === 0, label: "Enter PF, ESI and PT rates", href: "/settings" },
    { done: !!taxYear, label: "Enter this year's income-tax slabs", href: "/settings" },
    { done: holidayCount > 0, label: `Add ${ty} holidays`, href: "/settings/holidays" },
    { done: !!settings.verifiedBy, label: "Record your CA's check of the rates", href: "/settings" },
  ];
  const setupLeft = setup.filter((s) => !s.done).length;
  const byType = Object.entries(EMPLOYMENT_TYPES).map(([k, l]) => [l, active.filter((e) => e.employmentType === k).length] as const).filter(([, n]) => n > 0);
  const longToday = `${WEEKDAYS[weekday(today)]}, ${parseIso(today).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500">{longToday}</p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {officeId ? officeName.get(officeId) : "Everyone"}, today
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {offices.length > 0 && (
            <form className="flex items-center gap-2">
              <label htmlFor="office" className="sr-only">Office</label>
              <select id="office" name="office" defaultValue={officeId ?? ""} className="input w-auto! py-1.5!">
                <option value="">All offices</option>
                {offices.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
              <button className="btn-secondary py-1.5!" type="submit">Show</button>
            </form>
          )}
          <Link href="/attendance" className="btn-secondary">Mark attendance</Link>
          <Link href="/payroll" className="btn">Run payroll</Link>
        </div>
      </div>

      {setupLeft > 0 && (
        <section className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Finish setting up</h2>
            <span className="text-sm text-slate-500">{setup.length - setupLeft} of {setup.length} done</span>
          </div>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {setup.map((s) => (
              <li key={s.label}>
                <Link href={s.href} className={`flex items-center gap-3 rounded-lg border px-3 py-2 text-sm ${s.done ? "border-slate-100 text-slate-400" : "border-slate-200 hover:border-brand-200 hover:bg-brand-50"}`}>
                  <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${s.done ? "bg-brand-600 text-white" : "border border-slate-300"}`}>
                    {s.done && <CheckIcon className="h-3.5 w-3.5" />}
                  </span>
                  {s.label}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* The roll call: who is away today, by name. */}
      <section className="card overflow-hidden">
        {off || (holidayName && onHoliday.length === employed.length) ? (
          <div className="p-6">
            <p className="text-lg font-semibold text-slate-900">{holidayName ? `Holiday: ${holidayName}` : "Weekly off"}</p>
            <p className="text-sm text-slate-500">No attendance is expected today.</p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-100 p-5">
              <div>
                <p className="text-4xl font-semibold tracking-tight text-slate-900 tabular-nums">
                  {inToday}<span className="text-slate-300"> / {working.length}</span>
                </p>
                <p className="mt-1 text-sm text-slate-600">
                  in today{marked === 0 && working.length > 0 ? ". Nobody has been marked yet, so everyone counts as present." : `. ${marked} marked so far.`}
                </p>
              </div>
              {working.length > 0 && (
                <div className="flex h-2.5 w-full max-w-sm overflow-hidden rounded-full bg-slate-100 sm:w-72" aria-hidden="true">
                  <span className="bg-emerald-500" style={{ width: `${(inToday - halfDay.length) / working.length * 100}%` }} />
                  <span className="bg-amber-300" style={{ width: `${halfDay.length / working.length * 100}%` }} />
                  <span className="bg-brand-300" style={{ width: `${onLeave.length / working.length * 100}%` }} />
                  <span className="bg-red-600" style={{ width: `${absent.length / working.length * 100}%` }} />
                </div>
              )}
            </div>
            <div className="grid divide-y divide-slate-100 md:grid-cols-3 md:divide-x md:divide-y-0">
              <div className="p-4">
                <h2 className="mb-2 flex items-center justify-between px-2 text-sm font-semibold text-red-800">
                  Absent <span className="tabular-nums">{absent.length}</span>
                </h2>
                {absent.length ? (
                  <ul>{absent.map((e) => <Person key={e.id} e={e} tone="red" office={officeId ? undefined : officeName.get(e.officeId ?? 0)} />)}</ul>
                ) : <p className="px-2 text-sm text-slate-500">Nobody marked absent.</p>}
                {halfDay.length > 0 && (
                  <>
                    <h3 className="mt-3 mb-1 px-2 text-xs font-semibold text-amber-800">Half day</h3>
                    <ul>{halfDay.map((e) => <Person key={e.id} e={e} tone="amber" />)}</ul>
                  </>
                )}
              </div>
              <div className="p-4">
                <h2 className="mb-2 flex items-center justify-between px-2 text-sm font-semibold text-brand-800">
                  On leave <span className="tabular-nums">{onLeave.length}</span>
                </h2>
                {onLeave.length ? (
                  <ul>{onLeave.map((e) => <Person key={e.id} e={e} tone="sky" note={leaveCode(e.id)} />)}</ul>
                ) : <p className="px-2 text-sm text-slate-500">Nobody on leave.</p>}
                {onHoliday.length > 0 && <p className="mt-3 px-2 text-xs text-slate-500">{onHoliday.length} on an office holiday{holidayName ? ` (${holidayName})` : ""}.</p>}
              </div>
              <div className="p-4">
                <h2 className="mb-2 px-2 text-sm font-semibold text-slate-700">Absent yesterday</h2>
                {absentYesterdayList.length ? (
                  <ul>{absentYesterdayList.map((e) => <Person key={e.id} e={e} tone="red" note={absent.includes(e) ? "absent again today" : undefined} />)}</ul>
                ) : <p className="px-2 text-sm text-slate-500">Nobody.</p>}
                <Link href="/attendance" className="mt-3 inline-block px-2 text-sm font-medium text-brand-700 hover:underline">Open the attendance register</Link>
              </div>
            </div>
          </>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card p-5 lg:col-span-2">
          <h2 className="mb-3 font-semibold">Birthdays and work anniversaries</h2>
          {celebrations.length === 0 ? (
            <p className="text-sm text-slate-500">
              None in the next two weeks.{active.some((e) => !e.dateOfBirth) && " Add dates of birth on employee profiles to see birthdays here."}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {celebrations.map((c) => (
                <li key={`${c.kind}-${c.id}`} className="flex items-center gap-4 py-2.5">
                  <span className={`w-24 shrink-0 text-sm whitespace-nowrap ${c.inDays === 0 ? "font-semibold text-brand-700" : "text-slate-500"}`}>{whenLabel(c.inDays, c.date)}</span>
                  <Link href={`/employees/${c.id}`} className="min-w-0 grow truncate text-sm font-medium text-slate-900 hover:text-brand-700">{c.name}</Link>
                  <span className="shrink-0 text-sm text-slate-600">
                    {c.kind === "birthday" ? "Birthday" : `${c.years} year${c.years === 1 ? "" : "s"} with us`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card p-5">
          <h2 className="mb-3 font-semibold">People</h2>
          <p className="text-3xl font-semibold tabular-nums">{active.length}<span className="ml-2 text-sm font-normal text-slate-500">working here</span></p>
          <ul className="mt-3 space-y-1 text-sm text-slate-600">
            {byType.map(([l, n]) => <li key={l} className="flex justify-between"><span>{l}</span><span className="tabular-nums text-slate-900">{n}</span></li>)}
            <li className="flex justify-between"><span>On payroll</span><span className="tabular-nums text-slate-900">{active.filter((e) => e.payrollStatus === "on_payroll").length}</span></li>
          </ul>
          {probation.length > 0 && (
            <div className="mt-4 border-t border-slate-100 pt-3">
              <h3 className="text-sm font-semibold text-amber-800">Probation ending soon</h3>
              <ul className="mt-1 space-y-1 text-sm">
                {probation.map((e) => (
                  <li key={e.id} className="flex justify-between gap-2">
                    <Link href={`/employees/${e.id}?tab=work`} className="truncate text-slate-900 hover:text-brand-700">{e.name}</Link>
                    <span className={e.probationEndDate! < today ? "text-red-700" : "text-slate-500"}>{shortDate(e.probationEndDate!)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <Link href={officeId ? `/employees?office=${officeId}` : "/employees"} className="mt-4 inline-block text-sm font-medium text-brand-700 hover:underline">See everyone</Link>
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card lg:col-span-2">
          <div className="flex items-center justify-between px-5 pt-5 pb-3">
            <h2 className="font-semibold">Leave and permissions waiting for you</h2>
            <Link href="/leave" className="text-sm text-brand-700 hover:underline">Open leave</Link>
          </div>
          {pending.length + pendingPerm.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-slate-500">You&apos;re all caught up.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {pendingPerm.slice(0, 5).map((p) => (
                <li key={`p${p.id}`}>
                  <Link href="/leave" className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-slate-50">
                    <span><span className="font-medium">{p.name}</span>, permission</span>
                    <span className="flex items-center gap-2 text-slate-500 tabular-nums">
                      {shortDate(p.date)}, {timeLabel(p.start)} to {timeLabel(p.end)} <ChevronRight className="h-4 w-4" />
                    </span>
                  </Link>
                </li>
              ))}
              {pending.slice(0, 5).map((p) => (
                <li key={p.id}>
                  <Link href="/leave" className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-slate-50">
                    <span><span className="font-medium">{p.name}</span>, {p.type.toLowerCase()}</span>
                    <span className="flex items-center gap-2 text-slate-500 tabular-nums">
                      {shortDate(p.from)}{p.to !== p.from ? ` to ${shortDate(p.to)}` : ""} ({p.days} {p.days === 1 ? "day" : "days"}) <ChevronRight className="h-4 w-4" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Payroll</h2>
            <Link href="/payroll" className="text-sm text-brand-700 hover:underline">All months</Link>
          </div>
          {lastRun ? (
            <Link href={`/payroll/${lastRun.id}`} className="block rounded-lg border border-slate-200 p-4 hover:border-brand-200 hover:bg-brand-50/50">
              <div className="flex items-center justify-between">
                <span className="font-medium">{periodLabel(lastRun.year, lastRun.month)}</span>
                <span className={`badge ${lastRun.status === "finalized" ? "bg-brand-50 text-brand-700" : "bg-amber-50 text-amber-700"}`}>
                  {lastRun.status === "finalized" ? "Finalized" : "Draft"}
                </span>
              </div>
              <div className="mt-2 text-2xl font-semibold tabular-nums">{rupees(lastRun.net)}</div>
              <div className="text-xs text-slate-500">take-home for {lastRun.count} {lastRun.count === 1 ? "person" : "people"}</div>
            </Link>
          ) : (
            <p className="text-sm text-slate-500">No payroll months yet.</p>
          )}
          <Link href="/payroll/payslip-maker" className="mt-3 inline-block text-sm font-medium text-brand-700 hover:underline">Make a one-off payslip</Link>
        </section>
      </div>

      {tasks.length > 0 && (
        <section className="card p-5">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold">Hiring tasks for today</h2>
            <Link href="/hiring/tasks" className="text-sm text-brand-700 hover:underline">All tasks</Link>
          </div>
          <TaskList tasks={tasks.slice(0, 6)} back="/" />
        </section>
      )}
    </div>
  );
}
