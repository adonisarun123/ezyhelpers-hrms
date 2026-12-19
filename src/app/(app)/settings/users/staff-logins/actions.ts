"use server";
import { randomInt } from "node:crypto";
import { and, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { hashPassword, requirePermission } from "@/lib/auth";
import { legacyRole } from "@/lib/permissions";
import { tempPassword } from "@/lib/staff-logins";
import { loadPlan } from "./data";

export type CreatedLogin = { name: string; empCode: string; email: string; password: string; manager: boolean };
export type LoginsResult = { created: CreatedLogin[]; error?: string } | null;

/**
 * Makes a login for each employee the HR person ticked. Each gets a temporary
 * password, shown once on screen, and must set their own at first sign-in.
 */
export async function createStaffLogins(_prev: LoginsResult, fd: FormData): Promise<LoginsResult> {
  await requirePermission("users");
  const picked = new Set(fd.getAll("employeeId").map(Number));
  const plan = (await loadPlan()).create.filter((c) => picked.has(c.employeeId));
  if (!plan.length) return { created: [], error: "Tick at least one person." };
  const created: CreatedLogin[] = [];
  for (const c of plan) {
    const password = tempPassword(randomInt);
    try {
      await db.insert(schema.users).values({
        email: c.email, name: c.name, roles: c.roles, role: legacyRole(c.roles), employeeId: c.employeeId,
        passwordHash: await hashPassword(password), mustChangePassword: true,
      });
    } catch (e) {
      console.error("staff login not created", c.email, e);
      continue; // someone else made it a moment ago; the list refreshes
    }
    created.push({ name: c.name, empCode: c.empCode, email: c.email, password, manager: c.roles.includes("manager") });
  }
  await audit("create", "user", `${created.length} staff`, `Created ${created.length} staff login(s)`, { emails: created.map((c) => c.email) });
  revalidatePath("/settings/users");
  revalidatePath("/settings/users/staff-logins");
  return { created };
}

/** Adds the Manager role to logins whose employee has people reporting to them. */
export async function grantManagerRole(): Promise<void> {
  await requirePermission("users");
  const ids = (await loadPlan()).needManager.map((m) => m.userId);
  if (ids.length) {
    await db.update(schema.users)
      .set({ roles: sql`array_append(${schema.users.roles}, 'manager')` })
      .where(and(inArray(schema.users.id, ids), sql`not ('manager' = any(${schema.users.roles}))`));
    await audit("update", "user", `${ids.length} managers`, `Gave the Manager role to ${ids.length} login(s) with people reporting to them`);
  }
  revalidatePath("/settings/users");
  revalidatePath("/settings/users/staff-logins");
}

