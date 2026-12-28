import "server-only";
import { and, arrayContains, eq, inArray, or } from "drizzle-orm";
import { db, schema } from "@/db";

/**
 * Employee ids a manager looks after: the people picked for them under
 * Settings, Users and roles, plus everyone whose employee profile names the
 * manager's own employee record as "Reports to".
 */
export async function teamIds(userId: number): Promise<number[]> {
  const [picked, user] = await Promise.all([
    db.select({ id: schema.managerTeam.employeeId }).from(schema.managerTeam).where(eq(schema.managerTeam.userId, userId)),
    db.query.users.findFirst({ where: eq(schema.users.id, userId), columns: { employeeId: true } }),
  ]);
  const ids = new Set(picked.map((r) => r.id));
  if (user?.employeeId) {
    const reports = await db.select({ id: schema.employees.id }).from(schema.employees)
      .where(eq(schema.employees.reportingManagerId, user.employeeId));
    for (const r of reports) ids.add(r.id);
  }
  return [...ids];
}

export async function isInTeam(userId: number, employeeId: number): Promise<boolean> {
  return (await teamIds(userId)).includes(employeeId);
}

/**
 * Managers who can approve this employee's leave (besides HR): active users
 * with the Manager role who picked them, or whose linked employee is their
 * "Reports to".
 */
export async function approvers(employeeId: number): Promise<{ userId: number; email: string; name: string }[]> {
  const employee = await db.query.employees.findFirst({
    where: eq(schema.employees.id, employeeId), columns: { reportingManagerId: true },
  });
  const picked = db.select({ id: schema.managerTeam.userId }).from(schema.managerTeam)
    .where(eq(schema.managerTeam.employeeId, employeeId));
  const rows = await db.select({ userId: schema.users.id, name: schema.users.name, email: schema.users.email, empName: schema.employees.name })
    .from(schema.users)
    .leftJoin(schema.employees, eq(schema.employees.id, schema.users.employeeId))
    .where(and(
      eq(schema.users.active, true),
      arrayContains(schema.users.roles, ["manager"]),
      or(
        inArray(schema.users.id, picked),
        employee?.reportingManagerId ? eq(schema.users.employeeId, employee.reportingManagerId) : undefined,
      ),
    ));
  return rows.map((r) => ({ userId: r.userId, email: r.email, name: r.empName ?? r.name ?? r.email }));
}

export async function approverNames(employeeId: number): Promise<string[]> {
  return [...new Set((await approvers(employeeId)).map((r) => r.name))];
}
