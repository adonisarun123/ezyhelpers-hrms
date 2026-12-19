import "server-only";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db, schema } from "@/db";
import { can, cleanRoles, homeFor, type Permission, type Role } from "@/lib/permissions";

const COOKIE = "eh_session";
const MAX_AGE = 60 * 60 * 12; // 12 hours

export type Session = {
  userId: number;
  email: string;
  name: string | null;
  roles: Role[];
  employeeId: number | null;
  /** HR set this password; they must choose their own before anything else. */
  mustChangePassword: boolean;
};

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET must be set (32+ characters)");
  return new TextEncoder().encode(s);
}

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, 12);
}

export async function login(email: string, password: string): Promise<false | { mustChangePassword: boolean }> {
  const user = await db.query.users.findFirst({
    where: eq(schema.users.email, email.trim().toLowerCase()),
  });
  if (!user || !user.active || !(await bcrypt.compare(password, user.passwordHash))) return false;
  await db.update(schema.users).set({ lastLoginAt: new Date() }).where(eq(schema.users.id, user.id));
  const token = await new SignJWT({
    email: user.email,
    role: user.role,
    employeeId: user.employeeId,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(user.id))
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
  return { mustChangePassword: user.mustChangePassword };
}

export async function logout() {
  (await cookies()).delete(COOKIE);
}

/**
 * The cookie only proves who you are. Roles, active status and the linked
 * employee are read from the database on every request, so a role change or
 * deactivation takes effect straight away.
 */
export const getSession = cache(async (): Promise<Session | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  let userId: number;
  try {
    const { payload } = await jwtVerify(token, secret());
    userId = Number(payload.sub);
  } catch {
    return null;
  }
  if (!Number.isInteger(userId)) return null;
  const user = await db.query.users.findFirst({ where: eq(schema.users.id, userId) });
  if (!user || !user.active) return null;
  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    roles: cleanRoles(user.roles),
    employeeId: user.employeeId,
    mustChangePassword: user.mustChangePassword,
  };
});

export async function requireSession() {
  const s = await getSession();
  if (!s) redirect("/login");
  return s;
}

/**
 * For pages and server actions: sends the user to their own home page if not
 * allowed, and to Account first while HR's password still has to be replaced.
 */
export async function requirePermission(perm: Permission) {
  const s = await requireSession();
  if (s.mustChangePassword) redirect("/account?first=1");
  if (!allowed(s, perm)) redirect(homeFor(s.roles, s.employeeId != null));
  return s;
}

/** For route handlers: the session if allowed, else null (answer 404/403). */
export async function sessionWith(perm: Permission) {
  const s = await getSession();
  return s && !s.mustChangePassword && allowed(s, perm) ? s : null;
}

export function allowed(s: Session, perm: Permission) {
  if (perm === "self" && s.employeeId == null) return false;
  return can(s.roles, perm);
}
