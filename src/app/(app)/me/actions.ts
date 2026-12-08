"use server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import { todayIst } from "@/lib/dates";

async function me() {
  const s = await requirePermission("self");
  if (!s.employeeId) redirect("/me?error=This+login+is+not+linked+to+an+employee");
  const e = await db.query.employees.findFirst({ where: eq(schema.employees.id, s.employeeId) });
  if (!e || e.status !== "active") redirect("/me?error=Check-in+is+only+for+current+staff");
  return e;
}

/** Marks today present and records the check-in time (first check-in of the day wins). */
export async function checkIn() {
  const e = await me();
  const date = todayIst();
  const now = new Date();
  const existing = await db.query.attendance.findFirst({
    where: and(eq(schema.attendance.employeeId, e.id), eq(schema.attendance.date, date)),
  });
  if (existing?.checkInAt) redirect("/me?ok=You+have+already+checked+in+today");
  await db.insert(schema.attendance).values({ employeeId: e.id, date, status: "present", checkInAt: now })
    .onConflictDoUpdate({
      target: [schema.attendance.employeeId, schema.attendance.date],
      set: { status: "present", checkInAt: now, updatedAt: now },
    });
  await audit("check_in", "attendance", date, `${e.name} checked in`);
  revalidatePath("/me");
  redirect("/me?ok=Checked+in.+Have+a+good+day!");
}

export async function checkOut() {
  const e = await me();
  const date = todayIst();
  const now = new Date();
  const row = await db.query.attendance.findFirst({
    where: and(eq(schema.attendance.employeeId, e.id), eq(schema.attendance.date, date)),
  });
  if (!row?.checkInAt) redirect("/me?error=Check+in+first");
  await db.update(schema.attendance).set({ checkOutAt: now, updatedAt: now }).where(eq(schema.attendance.id, row.id));
  await audit("check_out", "attendance", date, `${e.name} checked out`);
  revalidatePath("/me");
  redirect("/me?ok=Checked+out.+See+you+tomorrow!");
}
