import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { requirePermission } from "@/lib/auth";
import { saveLeaveType } from "../actions";
import { savePermissionRules } from "../../leave/permission-actions";
import { getStatutorySettings } from "@/lib/settings";
import { SettingsNav } from "../nav";

export default async function LeaveTypes({ searchParams }: PageProps<"/settings/leave-types">) {
  await requirePermission("settings");
  const { error, ok } = await searchParams;
  const types = await db.select().from(schema.leaveTypes).orderBy(asc(schema.leaveTypes.code));
  const rules = await getStatutorySettings();
  const row = (t?: (typeof types)[number]) => (
    <form key={t?.id ?? "new"} action={saveLeaveType.bind(null, t?.id ?? null)}
      className="grid items-end gap-2 border-b border-slate-100 py-3 sm:grid-cols-[6rem_1fr_8rem_auto_auto_auto]">
      <div><label className="label">Code</label><input className="input" name="code" required defaultValue={t?.code ?? ""} placeholder="CL" /></div>
      <div><label className="label">Name</label><input className="input" name="name" required defaultValue={t?.name ?? ""} placeholder="Casual Leave" /></div>
      <div><label className="label">Days per year</label><input className="input" name="annualQuota" type="number" min={0} step={0.5} defaultValue={t?.annualQuota ?? 0} /></div>
      <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="paid" defaultChecked={t?.paid ?? true} className="h-4 w-4 accent-brand-600" />Paid</label>
      {t ? (
        <label className="flex items-center gap-2 pb-2 text-sm">
          <input type="hidden" name="hasActive" value="1" />
          <input type="checkbox" name="active" defaultChecked={t.active} className="h-4 w-4 accent-brand-600" />Active
        </label>
      ) : <span />}
      <button className={t ? "btn-secondary" : "btn"} type="submit">{t ? "Save" : "Add"}</button>
    </form>
  );
  return (
    <div className="space-y-6">
      <SettingsNav active="/settings/leave-types" />
      <Flash error={error} ok={ok} />
      <section className="card p-5">
        <p className="mb-2 text-sm text-slate-500">
          Unpaid leave counts as loss of pay. &quot;Days per year&quot; is the yearly allowance (January to December); 0 means
          no allowance is tracked. Set these to your leave policy.
        </p>
        {types.map((t) => row(t))}
        <h3 className="mt-4 text-sm font-semibold">Add a leave type</h3>
        {row()}
      </section>
      <section className="card p-5">
        <h2 className="font-semibold">Permissions (a few hours away)</h2>
        <p className="mb-3 mt-1 text-sm text-slate-500">
          Staff can ask to come in late, leave early or step out for a few hours. A permission is paid and does not use
          leave balance. Set how many are allowed each month and the longest one; 0 means no limit. Anything longer should be
          half-day leave.
        </p>
        <form action={savePermissionRules} className="grid items-end gap-3 sm:grid-cols-[12rem_12rem_auto]">
          <div>
            <label className="label" htmlFor="permissionsPerMonth">Permissions a month</label>
            <input className="input" id="permissionsPerMonth" name="permissionsPerMonth" type="number" min={0} max={31} step={1} required defaultValue={rules.permissionsPerMonth} />
          </div>
          <div>
            <label className="label" htmlFor="permissionMaxHours">Longest permission (hours)</label>
            <input className="input" id="permissionMaxHours" name="permissionMaxHours" type="number" min={0} max={12} step={0.25} required defaultValue={rules.permissionMaxMinutes / 60} />
          </div>
          <button className="btn-secondary" type="submit">Save</button>
        </form>
      </section>
    </div>
  );
}
