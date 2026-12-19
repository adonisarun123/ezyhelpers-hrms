"use server";
import { audit } from "@/lib/audit";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { hashPassword, requireSession } from "@/lib/auth";
import { homeFor } from "@/lib/permissions";

export async function changePassword(fd: FormData) {
  const session = await requireSession();
  const back = session.mustChangePassword ? "/account?first=1&" : "/account?";
  const current = String(fd.get("current") ?? "");
  const next = String(fd.get("next") ?? "");
  const user = await db.query.users.findFirst({ where: eq(schema.users.id, session.userId) });
  if (!user || !(await bcrypt.compare(current, user.passwordHash))) {
    redirect(`${back}error=Current+password+is+wrong`);
  }
  if (next.length < 8) redirect(`${back}error=New+password+must+be+at+least+8+characters`);
  if (next !== String(fd.get("confirm") ?? "")) redirect(`${back}error=The+new+passwords+do+not+match`);
  if (next === current) redirect(`${back}error=Pick+a+new+password+that+is+different+from+the+current+one`);
  await db
    .update(schema.users)
    .set({ passwordHash: await hashPassword(next), mustChangePassword: false })
    .where(eq(schema.users.id, session.userId));
  await audit("update", "user", session.userId, "Changed own password");
  if (session.mustChangePassword) {
    const home = homeFor(session.roles, session.employeeId != null);
    redirect(`${home}${home.includes("?") ? "&" : "?"}ok=Password+changed.+Welcome!`);
  }
  redirect("/account?ok=Password+changed");
}
