import "server-only";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Choice } from "@/components/employee-form";

/** Active offices for pickers, by name. */
export async function officeChoices(): Promise<Choice[]> {
  const rows = await db.select().from(schema.offices).where(eq(schema.offices.active, true)).orderBy(asc(schema.offices.name));
  return rows.map((o) => ({ id: o.id, label: o.city && !o.name.toLowerCase().includes(o.city.toLowerCase()) ? `${o.name} (${o.city})` : o.name }));
}

/** Everyone still working here, as possible reporting managers. */
export async function managerChoices(): Promise<Choice[]> {
  const rows = await db.select({ id: schema.employees.id, name: schema.employees.name, designation: schema.employees.designation })
    .from(schema.employees).where(eq(schema.employees.status, "active")).orderBy(asc(schema.employees.name));
  return rows.map((r) => ({ id: r.id, label: r.designation ? `${r.name}, ${r.designation}` : r.name }));
}

export async function officeNames() {
  const rows = await db.select({ id: schema.offices.id, name: schema.offices.name }).from(schema.offices);
  return new Map(rows.map((r) => [r.id, r.name]));
}
