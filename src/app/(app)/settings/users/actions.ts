"use server";
import { and, arrayContains, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { hashPassword, requirePermission } from "@/lib/auth";
import { cleanRoles, legacyRole, roleLabels } from "@/lib/permissions";
import { checkActorMayEdit, checkAdminSafety, checkUserInput, parseUserForm, type UserInput } from "@/lib/user-rules";

function go(path: string, q: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}${q}`);
}
function fail(path: string, msg: string): never {
  go(path, `error=${encodeURIComponent(msg)}`);
}

function uniqueViolation(e: unknown) {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.code === "23505" || err?.cause?.code === "23505";
}

async function otherActiveAdmins(exceptId: number) {
  const rows = await db.select({ id: schema.users.id }).from(schema.users)
    .where(and(eq(schema.users.active, true), arrayContains(schema.users.roles, ["admin"]), ne(schema.users.id, exceptId)));
  return rows.length;
}

/** An employee can be linked to only one login. */
async function checkEmployeeFree(path: string, employeeId: number | null, userId: number | null) {
  if (!employeeId) return;
  const e = await db.query.employees.findFirst({ where: eq(schema.employees.id, employeeId) });
  if (!e) fail(path, "That employee no longer exists.");
  const other = await db.query.users.findFirst({ where: eq(schema.users.employeeId, employeeId) });
  if (other && other.id !== userId) fail(path, `${e.name} is already linked to the login ${other.email}.`);
}

async function saveTeam(tx: Pick<typeof db, "delete" | "insert">, userId: number, team: number[]) {
  await tx.delete(schema.managerTeam).where(eq(schema.managerTeam.userId, userId));
  if (team.length) await tx.insert(schema.managerTeam).values(team.map((employeeId) => ({ userId, employeeId })));
}

function fields(u: UserInput) {
  return { name: u.name, email: u.email, roles: u.roles, role: legacyRole(u.roles), employeeId: u.employeeId };
}

export async function createUser(fd: FormData) {
  const session = await requirePermission("users");
  const path = "/settings/users/new";
  const u = parseUserForm(fd);
  const problem = checkUserInput(u) ?? checkActorMayEdit(session.roles, [], u.roles);
  if (problem) fail(path, problem);
  const password = String(fd.get("password") ?? "");
  if (password.length < 8) fail(path, "The first password must be at least 8 characters.");
  await checkEmployeeFree(path, u.employeeId, null);
  const passwordHash = await hashPassword(password);
  let id: number;
  try {
    id = await db.transaction(async (tx) => {
      const [row] = await tx.insert(schema.users).values({ ...fields(u), passwordHash, mustChangePassword: true }).returning({ id: schema.users.id });
      await saveTeam(tx, row.id, u.team);
      return row.id;
    });
  } catch (e) {
    if (uniqueViolation(e)) fail(path, "A login with that email already exists.");
    throw e;
  }
  await audit("create", "user", u.email, `Added user ${u.email} as ${roleLabels(u.roles)}`, { team: u.team.length });
  revalidatePath("/settings/users");
  go(`/settings/users/${id}`, `ok=${encodeURIComponent(`${u.name ?? u.email} added. Share the email and first password with them; they will be asked to set their own when they first sign in.`)}`);
}

export async function updateUser(id: number, fd: FormData) {
  const session = await requirePermission("users");
  const path = `/settings/users/${id}`;
  const prev = await db.query.users.findFirst({ where: eq(schema.users.id, id) });
  if (!prev) fail("/settings/users", "User not found.");
  const u = parseUserForm(fd);
  const prevRoles = cleanRoles(prev.roles);
  const problem = checkUserInput(u) ?? checkActorMayEdit(session.roles, prevRoles, u.roles);
  if (problem) fail(path, problem);
  const safety = checkAdminSafety({
    actorId: session.userId, targetId: id,
    wasAdmin: prevRoles.includes("admin") && prev.active,
    willBeAdmin: u.roles.includes("admin"), willBeActive: prev.active,
    otherActiveAdmins: await otherActiveAdmins(id),
  });
  if (safety) fail(path, safety);
  await checkEmployeeFree(path, u.employeeId, id);
  try {
    await db.transaction(async (tx) => {
      await tx.update(schema.users).set(fields(u)).where(eq(schema.users.id, id));
      await saveTeam(tx, id, u.team);
    });
  } catch (e) {
    if (uniqueViolation(e)) fail(path, "Another login already uses that email.");
    throw e;
  }
  await audit("update", "user", u.email, `Updated ${u.email}: ${roleLabels(u.roles)}`, {
    roles: { from: roleLabels(prevRoles), to: roleLabels(u.roles) },
    ...(prev.email !== u.email ? { email: { from: prev.email, to: u.email } } : {}),
    team: u.team.length,
  });
  revalidatePath("/settings/users");
  go(path, "ok=Saved");
}

export async function resetPassword(id: number, fd: FormData) {
  const session = await requirePermission("users");
  const path = `/settings/users/${id}`;
  const user = await db.query.users.findFirst({ where: eq(schema.users.id, id) });
  if (!user) fail("/settings/users", "User not found.");
  const denied = checkActorMayEdit(session.roles, cleanRoles(user.roles));
  if (denied) fail(path, denied);
  const password = String(fd.get("password") ?? "");
  if (password.length < 8) fail(path, "The new password must be at least 8 characters.");
  await db.update(schema.users).set({ passwordHash: await hashPassword(password), mustChangePassword: true }).where(eq(schema.users.id, id));
  await audit("update", "user", user.email, `Reset the password for ${user.email}`);
  go(path, "ok=Password+reset.+Share+it+with+them+privately.+They+must+set+their+own+when+they+next+sign+in.");
}

export async function setUserActive(id: number, active: boolean) {
  const session = await requirePermission("users");
  const path = `/settings/users/${id}`;
  const user = await db.query.users.findFirst({ where: eq(schema.users.id, id) });
  if (!user) fail("/settings/users", "User not found.");
  const denied = checkActorMayEdit(session.roles, cleanRoles(user.roles));
  if (denied) fail(path, denied);
  const isAdmin = cleanRoles(user.roles).includes("admin");
  const safety = checkAdminSafety({
    actorId: session.userId, targetId: id,
    wasAdmin: isAdmin && user.active, willBeAdmin: isAdmin, willBeActive: active,
    otherActiveAdmins: await otherActiveAdmins(id),
  });
  if (safety) fail(path, safety);
  await db.update(schema.users).set({ active }).where(eq(schema.users.id, id));
  await audit(active ? "update" : "deactivate", "user", user.email, `${active ? "Reactivated" : "Deactivated"} ${user.email}`);
  revalidatePath("/settings/users");
  go(path, active ? "ok=Reactivated.+They+can+sign+in+again." : "ok=Deactivated.+They+are+signed+out+and+cannot+sign+in.");
}
