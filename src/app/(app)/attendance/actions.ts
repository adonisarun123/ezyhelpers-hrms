"use server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { isIsoDate } from "@/lib/dates";

const STATUSES = new Set(["present", "absent", "half_day"]);

export async function saveDay(date: string, fd: FormData) {
  await requireAdmin();
  if (!isIsoDate(date)) redirect("/attendance?error=Invalid+date");
  for (const [k, v] of fd.entries()) {
    if (!k.startsWith("st_")) continue;
    const employeeId = Number(k.slice(3));
    const status = String(v);
    if (!Number.isInteger(employeeId)) continue;
    if (status === "") {
      await db.delete(schema.attendance).where(and(eq(schema.attendance.employeeId, employeeId), eq(schema.attendance.date, date)));
    } else if (STATUSES.has(status)) {
      const s = status as "present" | "absent" | "half_day";
      await db.insert(schema.attendance).values({ employeeId, date, status: s })
        .onConflictDoUpdate({ target: [schema.attendance.employeeId, schema.attendance.date], set: { status: s, updatedAt: new Date() } });
    }
  }
  revalidatePath("/attendance");
  redirect(`/attendance?date=${date}&ok=Attendance+saved`);
}
