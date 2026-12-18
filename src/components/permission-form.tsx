import type { Employee } from "@/db/schema";
import { applyPermission } from "@/app/(app)/leave/permission-actions";
import { SubmitButton } from "@/components/submit-button";
import { durationLabel } from "@/lib/permission-calc";

/** Ask for (or, for HR, record) a few hours away on one working day. */
export function PermissionForm({ employees, perMonth, maxMinutes }: { employees?: Employee[]; perMonth: number; maxMinutes: number }) {
  const rules = [
    perMonth > 0 ? `${perMonth} a month` : "no monthly limit",
    maxMinutes > 0 ? `up to ${durationLabel(maxMinutes)} each` : "any length",
  ].join(", ");
  return (
    <form action={applyPermission} className="card grid gap-3 p-5 sm:grid-cols-3">
      <p className="text-sm text-slate-500 sm:col-span-3">
        For coming in late, leaving early or stepping out for a few hours. It is paid and does not use leave balance ({rules}).
        For longer, apply for half-day leave.
      </p>
      {employees && (
        <div className="sm:col-span-3">
          <label className="label" htmlFor="p_employeeId">Employee</label>
          <select className="input" id="p_employeeId" name="employeeId" required defaultValue="">
            <option value="" disabled>Choose…</option>
            {employees.map((e) => <option key={e.id} value={e.id}>{e.empCode} · {e.name}</option>)}
          </select>
        </div>
      )}
      <div>
        <label className="label" htmlFor="p_date">Date</label>
        <input className="input" id="p_date" name="date" type="date" required />
      </div>
      <div>
        <label className="label" htmlFor="p_start">From time</label>
        <input className="input" id="p_start" name="startTime" type="time" required />
      </div>
      <div>
        <label className="label" htmlFor="p_end">To time</label>
        <input className="input" id="p_end" name="endTime" type="time" required />
      </div>
      <div className="sm:col-span-3">
        <label className="label" htmlFor="p_reason">Reason (optional)</label>
        <input className="input" id="p_reason" name="reason" placeholder="e.g. bank visit, doctor appointment" />
      </div>
      <div className="flex flex-wrap items-center gap-4 sm:col-span-3">
        {employees && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="approveNow" defaultChecked className="h-4 w-4 accent-brand-600" /> Approve now
          </label>
        )}
        <SubmitButton className="btn ml-auto" pendingText="Saving…">{employees ? "Record permission" : "Ask for permission"}</SubmitButton>
      </div>
    </form>
  );
}
