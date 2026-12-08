"use server";
import { audit } from "@/lib/audit";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { hashPassword, requireSession } from "@/lib/auth";

export async function changePassword(fd: FormData) {
  const session = await requireSession();
  const current = String(fd.get("current") ?? "");
  const next = String(fd.get("next") ?? "");
  const user = await db.query.users.findFirst({ where: eq(schema.users.id, session.userId) });
  if (!user || !(await bcrypt.compare(current, user.passwordHash))) {
    redirect("/account?error=Current+password+is+wrong");
  }
  if (next.length < 8) redirect("/account?error=New+password+must+be+at+least+8+characters");
  if (next !== String(fd.get("confirm") ?? "")) redirect("/account?error=The+new+passwords+do+not+match");
  await db
    .update(schema.users)
    .set({ passwordHash: await hashPassword(next) })
    .where(eq(schema.users.id, session.userId));
  await audit("update", "user", session.userId, "Changed own password");
  redirect("/account?ok=Password+changed");
}
