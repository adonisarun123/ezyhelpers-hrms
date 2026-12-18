import { asc, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { LeaveForm } from "@/components/leave-form";
import { LeaveList } from "@/components/leave-list";
import { requirePermission } from "@/lib/auth";
import { num1 } from "@/lib/format";
import { balances, permissionRows } from "@/lib/leave";
import { PermissionForm } from "@/components/permission-form";
import { PermissionList } from "@/components/permission-list";
import { getStatutorySettings } from "@/lib/settings";

export default async function LeaveAdmin({ searchParams }: PageProps<"/leave">) {
  await requirePermission("leave");
  const sp = await searchParams;
  const year = new Date().getUTCFullYear();
  const staff = await db.select().from(schema.employees).where(eq(schema.employees.status, "active")).orderBy(asc(schema.employees.empCode));
  const types = await db.select().from(schema.leaveTypes).where(eq(schema.leaveTypes.active, true)).orderBy(asc(schema.leaveTypes.code));
  const base = db
    .select({ r: schema.leaveRequests, typeName: schema.leaveTypes.name, empName: schema.employees.name, empCode: schema.employees.empCode })
    .from(schema.leaveRequests)
    .innerJoin(schema.leaveTypes, eq(schema.leaveRequests.leaveTypeId, schema.leaveTypes.id))
    .innerJoin(schema.employees, eq(schema.leaveRequests.employeeId, schema.employees.id));
  const pending = await base.where(eq(schema.leaveRequests.status, "pending")).orderBy(asc(schema.leaveRequests.fromDate));
  const recent = await db
    .select({ r: schema.leaveRequests, typeName: schema.leaveTypes.name, empName: schema.employees.name, empCode: schema.employees.empCode })
    .from(schema.leaveRequests)
    .innerJoin(schema.leaveTypes, eq(schema.leaveRequests.leaveTypeId, schema.leaveTypes.id))
    .innerJoin(schema.employees, eq(schema.leaveRequests.employeeId, schema.employees.id))
    .orderBy(desc(schema.leaveRequests.createdAt))
    .limit(30);
  const { out } = await balances(staff.map((e) => e.id), year);
  const rules = await getStatutorySettings();
  const pendingPerm = await permissionRows(eq(schema.permissionRequests.status, "pending"), { oldestFirst: true });
  const recentPerm = await permissionRows(undefined, { limit: 20 });

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Leave</h1>
        <p className="text-sm text-slate-500">Approve leave and permissions, record them for staff without a login, and see balances.</p>
      </div>
      <Flash error={sp.error} ok={sp.ok} />
      <section className="space-y-3">
        <h2 className="font-semibold">Leave waiting for approval ({pending.length})</h2>
        <div className="card p-3"><LeaveList rows={pending} mode="admin" /></div>
      </section>
      {pendingPerm.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">Permissions waiting for approval ({pendingPerm.length})</h2>
          <div className="card p-3"><PermissionList rows={pendingPerm} mode="admin" /></div>
        </section>
      )}
      <section className="space-y-3">
        <h2 className="font-semibold">Record leave for an employee</h2>
        <LeaveForm types={types} employees={staff} />
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">Record a permission (a few hours)</h2>
        <PermissionForm employees={staff} perMonth={rules.permissionsPerMonth} maxMinutes={rules.permissionMaxMinutes} />
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">Balances, {year}</h2>
        <div className="card overflow-x-auto">
          <table className="table whitespace-nowrap">
            <thead><tr><th>Employee</th>{types.map((t) => <th key={t.id} className="text-right">{t.code}{t.annualQuota > 0 ? " left" : " taken"}</th>)}</tr></thead>
            <tbody>
              {staff.map((e) => (
                <tr key={e.id}>
                  <td><div className="font-medium">{e.name}</div><div className="text-xs text-slate-500">{e.empCode}</div></td>
                  {(out.get(e.id) ?? []).map((b) => (
                    <td key={b.type.id} className="text-right">{b.remaining === null ? num1(b.used) : num1(b.remaining)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">Recent leave requests</h2>
        <div className="card p-3"><LeaveList rows={recent} mode="admin" /></div>
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">Recent permissions</h2>
        <div className="card p-3"><PermissionList rows={recentPerm} mode="admin" /></div>
      </section>
    </div>
  );
}
