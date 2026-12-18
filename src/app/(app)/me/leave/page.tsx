import { asc, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { BalanceCards } from "@/components/balance-table";
import { Flash } from "@/components/flash";
import { LeaveForm } from "@/components/leave-form";
import { LeaveList } from "@/components/leave-list";
import { requirePermission } from "@/lib/auth";
import { balances, permissionRows } from "@/lib/leave";
import { PermissionForm } from "@/components/permission-form";
import { PermissionList } from "@/components/permission-list";
import { getStatutorySettings } from "@/lib/settings";

export default async function MyLeave({ searchParams }: PageProps<"/me/leave">) {
  const session = await requirePermission("self");
  const sp = await searchParams;
  if (!session.employeeId) {
    return <p className="text-sm text-slate-500">This login is not linked to an employee record.</p>;
  }
  const year = new Date().getUTCFullYear();
  const types = await db.select().from(schema.leaveTypes).where(eq(schema.leaveTypes.active, true)).orderBy(asc(schema.leaveTypes.code));
  const { out } = await balances([session.employeeId], year);
  const rows = await db
    .select({ r: schema.leaveRequests, typeName: schema.leaveTypes.name })
    .from(schema.leaveRequests)
    .innerJoin(schema.leaveTypes, eq(schema.leaveRequests.leaveTypeId, schema.leaveTypes.id))
    .where(eq(schema.leaveRequests.employeeId, session.employeeId))
    .orderBy(desc(schema.leaveRequests.fromDate))
    .limit(50);
  const rules = await getStatutorySettings();
  const perms = await permissionRows(eq(schema.permissionRequests.employeeId, session.employeeId), { limit: 30 });
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">My leave</h1>
        <p className="text-sm text-slate-500">Balances for {year}. Weekly offs and holidays inside your dates are not counted.</p>
      </div>
      <Flash error={sp.error} ok={sp.ok} />
      <BalanceCards list={out.get(session.employeeId) ?? []} />
      <section className="space-y-3">
        <h2 className="font-semibold">Apply for leave</h2>
        <LeaveForm types={types} />
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">My requests</h2>
        <div className="card p-3"><LeaveList rows={rows} mode="self" /></div>
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">Ask for permission (a few hours)</h2>
        <PermissionForm perMonth={rules.permissionsPerMonth} maxMinutes={rules.permissionMaxMinutes} />
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">My permissions</h2>
        <div className="card p-3"><PermissionList rows={perms} mode="self" /></div>
      </section>
    </div>
  );
}
