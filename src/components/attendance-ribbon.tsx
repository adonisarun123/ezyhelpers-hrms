import type { DayKind, MonthSummary } from "@/lib/attendance-calc";

type Day = { date: string; kind: DayKind; holiday?: string; leaveCode?: string; future: boolean };

/** Colour and words for each kind of day, shared by the ribbon and its legend. */
export const DAY_STYLE: Record<DayKind, { cell: string; label: string; short: string }> = {
  present: { cell: "bg-emerald-500 text-white", label: "Present", short: "P" },
  half_day: { cell: "bg-[linear-gradient(135deg,#10b981_50%,#fcd34d_50%)] text-slate-900", label: "Half day", short: "½" },
  absent: { cell: "bg-red-600 text-white", label: "Absent", short: "A" },
  paid_leave: { cell: "bg-brand-300 text-brand-900", label: "Paid leave", short: "L" },
  half_paid_leave: { cell: "bg-[linear-gradient(135deg,#10b981_50%,#75cef4_50%)] text-slate-900", label: "Half-day leave", short: "½" },
  unpaid_leave: { cell: "bg-violet-500 text-white", label: "Unpaid leave", short: "U" },
  half_unpaid_leave: { cell: "bg-[linear-gradient(135deg,#10b981_50%,#8b5cf6_50%)] text-slate-900", label: "Half-day unpaid leave", short: "½" },
  holiday: { cell: "bg-amber-100 text-amber-900", label: "Holiday", short: "H" },
  weekly_off: { cell: "bg-slate-100 text-slate-500", label: "Weekly off", short: "" },
  not_employed: { cell: "bg-transparent text-slate-300 border border-dashed border-slate-200", label: "Not employed yet or after leaving", short: "" },
};

const WD = ["S", "M", "T", "W", "T", "F", "S"];
const longDate = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/**
 * One month of attendance as a strip of day cells: the at-a-glance record on
 * an employee's page. Future days are shown faded, without a status.
 */
export function AttendanceRibbon({ days, today }: { days: Day[]; today: string }) {
  const used = new Set(days.filter((d) => !d.future).map((d) => d.kind));
  return (
    <div>
      <ol className="grid grid-cols-7 gap-1 sm:grid-cols-[repeat(16,minmax(0,1fr))] lg:grid-cols-[repeat(31,minmax(0,1fr))]" aria-label="Attendance by day">
        {days.map((d) => {
          const st = DAY_STYLE[d.kind];
          const day = Number(d.date.slice(8));
          const wd = new Date(`${d.date}T00:00:00Z`).getUTCDay();
          const label = d.future ? `${longDate(d.date)}: upcoming${d.kind === "holiday" || d.kind === "weekly_off" ? `, ${st.label.toLowerCase()}` : ""}`
            : `${longDate(d.date)}: ${d.holiday ? `Holiday, ${d.holiday}` : st.label}${d.leaveCode ? ` (${d.leaveCode})` : ""}`;
          return (
            <li key={d.date} title={label} aria-label={label}
              className={`flex aspect-[3/4] flex-col items-center justify-center rounded-md text-[11px] leading-none tabular-nums ${
                d.future ? (d.kind === "weekly_off" || d.kind === "holiday" ? DAY_STYLE[d.kind].cell + " opacity-60" : "border border-slate-200 bg-white text-slate-400")
                  : st.cell} ${d.date === today ? "ring-2 ring-brand-700 ring-offset-2" : ""}`}>
              <span className="opacity-80">{WD[wd]}</span>
              <span className="mt-0.5 font-semibold">{day}</span>
            </li>
          );
        })}
      </ol>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600" aria-label="Legend">
        {(Object.keys(DAY_STYLE) as DayKind[]).filter((k) => used.has(k)).map((k) => (
          <li key={k} className="flex items-center gap-1.5">
            <span className={`inline-block h-3 w-3 rounded-sm ${DAY_STYLE[k].cell}`} aria-hidden="true" />{DAY_STYLE[k].label}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The month in numbers, worded for HR. */
export function MonthNumbers({ s }: { s: MonthSummary }) {
  const n = (v: number) => (Number.isInteger(v) ? v : v.toFixed(1));
  const items: [string, number, string][] = [
    ["Present", s.present + s.halfDays * 0.5, "text-emerald-700"],
    ["Absent", s.absent + s.halfDays * 0.5, s.absent || s.halfDays ? "text-red-700" : "text-slate-900"],
    ["On leave", s.paidLeave + s.unpaidLeave, "text-slate-900"],
    ["Holidays and offs", s.holidays + s.weeklyOffs, "text-slate-900"],
    ["Loss of pay", s.lop, s.lop ? "text-red-700" : "text-slate-900"],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-5">
      {items.map(([label, v, c]) => (
        <div key={label}>
          <dt className="text-xs text-slate-500">{label}</dt>
          <dd className={`text-xl font-semibold tabular-nums ${c}`}>{n(v)}<span className="ml-1 text-sm font-normal text-slate-500">{v === 1 ? "day" : "days"}</span></dd>
        </div>
      ))}
    </dl>
  );
}
