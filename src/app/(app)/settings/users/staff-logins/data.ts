import "server-only";
import { db, schema } from "@/db";
import { planStaffLogins } from "@/lib/staff-logins";

/** Who needs a login, read fresh from the database. */
export async function loadPlan() {
  const [employees, users] = await Promise.all([
    db.select({
      id: schema.employees.id, name: schema.employees.name, empCode: schema.employees.empCode, email: schema.employees.email,
      status: schema.employees.status, reportingManagerId: schema.employees.reportingManagerId,
    }).from(schema.employees),
    db.select({ id: schema.users.id, email: schema.users.email, employeeId: schema.users.employeeId, roles: schema.users.roles, active: schema.users.active })
      .from(schema.users),
  ]);
  return planStaffLogins(employees, users);
}
