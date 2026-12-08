import "server-only";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";

/** Active employees for the link and team pickers, marking ones already linked to a login. */
export async function employeeOptions(forUserId: number | null) {
  const [emps, logins] = await Promise.all([
    db.select({ id: schema.employees.id, name: schema.employees.name, empCode: schema.employees.empCode, department: schema.employees.department })
      .from(schema.employees).where(eq(schema.employees.status, "active")).orderBy(asc(schema.employees.name)),
    db.select({ id: schema.users.id, email: schema.users.email, employeeId: schema.users.employeeId }).from(schema.users),
  ]);
  const taken = new Map(logins.filter((l) => l.employeeId && l.id !== forUserId).map((l) => [l.employeeId!, l.email]));
  return emps.map((e) => ({ ...e, takenBy: taken.get(e.id) ?? null }));
}
