import "server-only";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";

/** Employee ids a manager looks after. */
export async function teamIds(userId: number): Promise<number[]> {
  const rows = await db.select({ id: schema.managerTeam.employeeId }).from(schema.managerTeam)
    .where(eq(schema.managerTeam.userId, userId));
  return rows.map((r) => r.id);
}

export async function isInTeam(userId: number, employeeId: number): Promise<boolean> {
  const row = await db.query.managerTeam.findFirst({
    where: and(eq(schema.managerTeam.userId, userId), eq(schema.managerTeam.employeeId, employeeId)),
  });
  return !!row;
}
