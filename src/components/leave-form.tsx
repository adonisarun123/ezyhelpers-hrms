import type { Employee, LeaveType } from "@/db/schema";
import { applyLeave } from "@/app/(app)/leave/actions";
import { SubmitButton } from "@/components/submit-button";

const LENGTHS = [
  ["full", "Full day(s)"],
  ["first", "Half day, morning"],
  ["second", "Half day, afternoon"],
] as const;

export function LeaveForm({ types, employees }: { types: LeaveType[]; employees?: Employee[] }) {
  return (
    <form action={applyLeave} className="card grid gap-3 p-5 sm:grid-cols-3">
      {employees && (
        <div className="sm:col-span-3">
          <label className="label" htmlFor="employeeId">Employee</label>
          <select className="input" id="employeeId" name="employeeId" required defaultValue="">
            <option value="" disabled>Choose…</option>
            {employees.map((e) => <option key={e.id} value={e.id}>{e.empCode} · {e.name}</option>)}
          </select>
        </div>
      )}
      <fieldset className="sm:col-span-3">
        <legend className="label">How long?</legend>
        <div className="flex flex-wrap gap-2">
          {LENGTHS.map(([value, label]) => (
            <label key={value} className="cursor-pointer">
              <input type="radio" name="length" value={value} defaultChecked={value === "full"} className="peer sr-only" />
              <span className="inline-block rounded-full border border-slate-300 px-3 py-1.5 text-sm peer-checked:border-brand-600 peer-checked:bg-brand-50 peer-checked:font-medium peer-checked:text-brand-700 peer-focus-visible:ring-2 peer-focus-visible:ring-brand-300">
                {label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label className="label" htmlFor="leaveTypeId">Leave type</label>
        <select className="input" id="leaveTypeId" name="leaveTypeId" required>
          {types.map((t) => <option key={t.id} value={t.id}>{t.name}{t.paid ? "" : " (unpaid)"}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="fromDate">From (or the date of the half day)</label>
        <input className="input" id="fromDate" name="fromDate" type="date" required />
      </div>
      <div>
        <label className="label" htmlFor="toDate">To (leave empty for one day or a half day)</label>
        <input className="input" id="toDate" name="toDate" type="date" />
      </div>
      <div className="sm:col-span-3">
        <label className="label" htmlFor="reason">Reason (optional)</label>
        <input className="input" id="reason" name="reason" />
      </div>
      <div className="flex flex-wrap items-center gap-4 sm:col-span-3">
        {employees && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="approveNow" defaultChecked className="h-4 w-4 accent-brand-600" /> Approve now
          </label>
        )}
        <SubmitButton className="btn ml-auto" pendingText="Saving…">{employees ? "Record leave" : "Apply for leave"}</SubmitButton>
      </div>
    </form>
  );
}
