import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { BalanceCards } from "@/components/balance-table";
import { Flash } from "@/components/flash";
import { LeaveForm } from "@/components/leave-form";
import { LeaveList } from "@/components/leave-list";
import { requirePermission } from "@/lib/auth";
import { balances, leaveRows, permissionRows } from "@/lib/leave";
import { approverNames } from "@/lib/team";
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
  const rows = await leaveRows(eq(schema.leaveRequests.employeeId, session.employeeId), { limit: 50 });
  const managers = await approverNames(session.employeeId);
  const waitingOn = managers.length ? `${managers.join(" or ")} (manager) or HR` : "HR";
  const rules = await getStatutorySettings();
  const perms = await permissionRows(eq(schema.permissionRequests.employeeId, session.employeeId), { limit: 30 });
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">My leave</h1>
        <p className="text-sm text-slate-500">Balances for {year}. Weekly offs and holidays inside your dates are not counted.</p>
        <p className="mt-1 text-sm text-slate-500">Your requests go to {waitingOn}. Whoever decides first settles it, and any remark they leave shows below.</p>
      </div>
      <Flash error={sp.error} ok={sp.ok} />
      <BalanceCards list={out.get(session.employeeId) ?? []} />
      <section className="space-y-3">
        <h2 className="font-semibold">Apply for leave</h2>
        <LeaveForm types={types} />
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">My requests</h2>
        <div className="card p-3"><LeaveList rows={rows} mode="self" waitingOn={waitingOn} /></div>
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">Ask for permission (a few hours)</h2>
        <PermissionForm perMonth={rules.permissionsPerMonth} maxMinutes={rules.permissionMaxMinutes} />
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">My permissions</h2>
        <div className="card p-3"><PermissionList rows={perms} mode="self" waitingOn={waitingOn} /></div>
      </section>
    </div>
  );
}
