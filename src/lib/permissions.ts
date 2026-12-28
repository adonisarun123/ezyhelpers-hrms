/**
 * Roles and what each one can do. A user can hold several roles; they get
 * everything any of their roles allows. Pure module (no DB), so it can be
 * imported by client components and tests.
 */
export const ROLES = ["admin", "hr", "manager", "staff"] as const;
export type Role = (typeof ROLES)[number];

export type Permission =
  | "users" // add users, assign roles
  | "settings" // statutory rates, holidays, leave types, activity log
  | "dashboard"
  | "employees"
  | "attendance"
  | "leave"
  | "payroll"
  | "tax"
  | "hiring"
  | "santa" // Secret Santa events (never shows who gives to whom)
  | "events" // announce events and see who replied
  | "team" // a manager's own team: leave approvals, attendance
  | "interviews" // interviews you are on the panel for: candidate details, CV, feedback
  | "self"; // own profile, payslips, check-in, leave, tax declaration

const ALL: Permission[] = ["users", "settings", "dashboard", "employees", "attendance", "leave", "payroll", "tax", "hiring", "santa", "events"];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  admin: ALL,
  hr: ["users", "settings", "dashboard", "employees", "attendance", "leave", "payroll", "tax", "hiring", "santa", "events"],
  manager: ["team", "interviews"],
  staff: ["self"],
};

export const ROLE_INFO: Record<Role, { label: string; summary: string }> = {
  admin: { label: "Admin", summary: "Everything. Only an Admin can make someone else an Admin." },
  hr: { label: "HR", summary: "Employees, attendance, leave, payroll, income tax, hiring, events, Secret Santa, settings, and adding users (except Admins)." },
  manager: { label: "Manager", summary: "Approves leave and sees attendance for the team you pick. Sees the interviews they are on and gives feedback." },
  staff: { label: "Staff", summary: "Own home page: check-in, payslips, leave requests and tax declaration. Needs a linked employee." },
};

export function isRole(v: unknown): v is Role {
  return typeof v === "string" && (ROLES as readonly string[]).includes(v);
}

/** Keep only known roles, in a stable order, without duplicates. */
export function cleanRoles(values: unknown[]): Role[] {
  const set = new Set(values.filter(isRole));
  return ROLES.filter((r) => set.has(r));
}

export function can(roles: readonly Role[], perm: Permission): boolean {
  return roles.some((r) => ROLE_PERMISSIONS[r]?.includes(perm));
}

export function roleLabels(roles: readonly Role[]): string {
  return roles.length ? roles.map((r) => ROLE_INFO[r].label).join(", ") : "No role";
}

/** The legacy single-role column, kept in step for older code reading the same DB. */
export function legacyRole(roles: readonly Role[]): "hr_admin" | "employee" {
  return roles.includes("admin") || roles.includes("hr") ? "hr_admin" : "employee";
}

/** Where to land after sign-in or when a page isn't allowed. */
export function homeFor(roles: readonly Role[], hasEmployee: boolean): string {
  if (can(roles, "dashboard")) return "/";
  if (can(roles, "team")) return "/team";
  if (can(roles, "self") && hasEmployee) return "/me";
  return "/account";
}
