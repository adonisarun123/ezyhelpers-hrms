import { cleanRoles, type Role } from "./permissions";

type Emp = { id: number; name: string; empCode: string; email: string | null; status: string; reportingManagerId: number | null };
type User = { id: number; email: string; employeeId: number | null; roles: unknown[]; active: boolean };

export type NewLogin = { employeeId: number; name: string; empCode: string; email: string; roles: Role[] };
export type LoginPlan = {
  /** Current staff with an email and no login yet. */
  create: NewLogin[];
  /** Current staff with no login and no email on their profile. */
  noEmail: Emp[];
  /** Current staff whose email is already used by another login. */
  emailTaken: (Emp & { email: string })[];
  /** Active logins whose employee has people reporting to them, but who lack the Manager role. */
  needManager: { userId: number; name: string; reports: number }[];
};

const looksLikeEmail = (v: string) => /^\S+@\S+\.\S+$/.test(v);

/**
 * Works out which logins to make for current staff. Pure, so it is unit-tested.
 * Anyone with people reporting to them also gets the Manager role, so their
 * team's leave reaches them.
 */
export function planStaffLogins(employees: Emp[], users: User[]): LoginPlan {
  const active = employees.filter((e) => e.status === "active");
  const reports = new Map<number, number>();
  for (const e of active) if (e.reportingManagerId) reports.set(e.reportingManagerId, (reports.get(e.reportingManagerId) ?? 0) + 1);
  const linked = new Set(users.map((u) => u.employeeId).filter((v): v is number => v != null));
  const taken = new Set(users.map((u) => u.email.toLowerCase()));
  const plan: LoginPlan = { create: [], noEmail: [], emailTaken: [], needManager: [] };

  for (const e of active) {
    if (linked.has(e.id)) continue;
    const email = (e.email ?? "").trim().toLowerCase();
    if (!email || !looksLikeEmail(email)) { plan.noEmail.push(e); continue; }
    if (taken.has(email)) { plan.emailTaken.push({ ...e, email }); continue; }
    taken.add(email);
    plan.create.push({
      employeeId: e.id, name: e.name, empCode: e.empCode, email,
      roles: reports.has(e.id) ? ["manager", "staff"] : ["staff"],
    });
  }

  const byId = new Map(employees.map((e) => [e.id, e]));
  for (const u of users) {
    if (!u.active || u.employeeId == null || !reports.has(u.employeeId)) continue;
    if (cleanRoles(u.roles).includes("manager")) continue;
    plan.needManager.push({ userId: u.id, name: byId.get(u.employeeId)?.name ?? u.email, reports: reports.get(u.employeeId)! });
  }
  return plan;
}

/** A random, readable temporary password (no look-alike characters). */
export function tempPassword(random: (max: number) => number, length = 10): string {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length }, () => chars[random(chars.length)]).join("");
}
