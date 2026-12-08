import { cleanRoles, type Role } from "./permissions";

export type UserInput = {
  name: string | null;
  email: string;
  roles: Role[];
  employeeId: number | null;
  team: number[];
};

/** Reads the add/edit user form. Pure, so it is unit-tested. */
export function parseUserForm(fd: FormData): UserInput {
  const name = String(fd.get("name") ?? "").trim().slice(0, 120) || null;
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const roles = cleanRoles(fd.getAll("roles"));
  const emp = Number(fd.get("employeeId"));
  const employeeId = Number.isInteger(emp) && emp > 0 ? emp : null;
  const team = roles.includes("manager")
    ? [...new Set(fd.getAll("team").map(Number).filter((n) => Number.isInteger(n) && n > 0))]
    : [];
  return { name, email, roles, employeeId, team };
}

/** Problems with the form itself, before looking at other users. */
export function checkUserInput(u: UserInput): string | null {
  if (!/^\S+@\S+\.\S+$/.test(u.email)) return "Enter a valid email address.";
  if (!u.roles.length) return "Pick at least one role.";
  if (u.roles.includes("staff") && !u.employeeId) return "Staff needs a linked employee, so they can see their own payslips and leave.";
  if (u.employeeId && u.team.includes(u.employeeId)) return "A manager cannot be in their own team. Their leave goes to HR.";
  return null;
}

/**
 * Guards against locking everyone out: you cannot take away your own admin
 * role or deactivate yourself, and there must always be one active admin.
 */
export function checkAdminSafety(opts: {
  actorId: number;
  targetId: number;
  wasAdmin: boolean;
  willBeAdmin: boolean;
  willBeActive: boolean;
  otherActiveAdmins: number;
}): string | null {
  const self = opts.actorId === opts.targetId;
  if (self && !opts.willBeActive) return "You cannot deactivate your own login.";
  if (self && opts.wasAdmin && !opts.willBeAdmin) return "You cannot remove your own Admin role. Ask another admin.";
  const losingAdmin = opts.wasAdmin && (!opts.willBeAdmin || !opts.willBeActive);
  if (losingAdmin && opts.otherActiveAdmins === 0) return "There must be at least one active Admin.";
  return null;
}

/** HR can manage users, but only an Admin can touch an Admin login or hand out the Admin role. */
export function checkActorMayEdit(actorRoles: readonly Role[], targetRoles: readonly Role[], newRoles: readonly Role[] = targetRoles): string | null {
  if (actorRoles.includes("admin")) return null;
  if (targetRoles.includes("admin")) return "Only an Admin can change an Admin's login.";
  if (newRoles.includes("admin")) return "Only an Admin can give someone the Admin role.";
  return null;
}
