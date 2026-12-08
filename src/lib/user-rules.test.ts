import { describe, expect, it } from "vitest";
import { can, homeFor, legacyRole } from "./permissions";
import { checkAdminSafety, checkUserInput, parseUserForm } from "./user-rules";

const form = (entries: [string, string][]) => {
  const fd = new FormData();
  for (const [k, v] of entries) fd.append(k, v);
  return fd;
};

describe("permissions", () => {
  it("combines roles", () => {
    expect(can(["hr"], "users")).toBe(true);
    expect(can(["manager"], "interviews")).toBe(true);
    expect(can(["manager"], "hiring")).toBe(false);
    expect(can(["admin"], "users")).toBe(true);
    expect(can(["manager", "staff"], "team")).toBe(true);
    expect(can(["manager", "staff"], "payroll")).toBe(false);
    expect(can(["hr", "staff"], "self")).toBe(true);
  });
  it("keeps the legacy column in step", () => {
    expect(legacyRole(["hr"])).toBe("hr_admin");
    expect(legacyRole(["manager", "staff"])).toBe("employee");
  });
  it("sends each user to a page they can open", () => {
    expect(homeFor(["staff"], true)).toBe("/me");
    expect(homeFor(["manager", "staff"], true)).toBe("/team");
    expect(homeFor(["hr"], false)).toBe("/");
    expect(homeFor(["staff"], false)).toBe("/account");
  });
});

describe("user form", () => {
  it("parses roles, ignores unknown ones, drops team unless manager", () => {
    const u = parseUserForm(form([["email", " A@B.com "], ["roles", "hr"], ["roles", "boss"], ["team", "3"], ["employeeId", ""]]));
    expect(u).toEqual({ name: null, email: "a@b.com", roles: ["hr"], employeeId: null, team: [] });
    const m = parseUserForm(form([["email", "m@b.com"], ["roles", "staff"], ["roles", "manager"], ["team", "3"], ["team", "3"], ["team", "4"], ["employeeId", "7"]]));
    expect(m.roles).toEqual(["manager", "staff"]);
    expect(m.team).toEqual([3, 4]);
  });
  it("rejects bad input", () => {
    const base = { name: null, email: "a@b.com", roles: ["hr" as const], employeeId: null, team: [] };
    expect(checkUserInput(base)).toBeNull();
    expect(checkUserInput({ ...base, email: "nope" })).toMatch(/email/);
    expect(checkUserInput({ ...base, roles: [] })).toMatch(/at least one/);
    expect(checkUserInput({ ...base, roles: ["staff"] })).toMatch(/linked employee/);
    expect(checkUserInput({ ...base, roles: ["manager"], employeeId: 5, team: [5] })).toMatch(/own team/);
  });
});

describe("admin safety", () => {
  const base = { actorId: 1, targetId: 1, wasAdmin: true, willBeAdmin: true, willBeActive: true, otherActiveAdmins: 0 };
  it("blocks self lock-out and losing the last admin", () => {
    expect(checkAdminSafety(base)).toBeNull();
    expect(checkAdminSafety({ ...base, willBeActive: false })).toMatch(/your own login/);
    expect(checkAdminSafety({ ...base, willBeAdmin: false, otherActiveAdmins: 2 })).toMatch(/own Admin/);
    expect(checkAdminSafety({ ...base, targetId: 2, willBeAdmin: false })).toMatch(/at least one/);
    expect(checkAdminSafety({ ...base, targetId: 2, willBeAdmin: false, otherActiveAdmins: 1 })).toBeNull();
  });
});

describe("HR managing users", () => {
  it("cannot touch Admins or create them", async () => {
    const { checkActorMayEdit } = await import("./user-rules");
    expect(checkActorMayEdit(["hr"], [], ["manager", "staff"])).toBeNull();
    expect(checkActorMayEdit(["hr"], [], ["admin"])).toMatch(/Admin role/);
    expect(checkActorMayEdit(["hr"], ["admin"], ["admin"])).toMatch(/Admin's login/);
    expect(checkActorMayEdit(["admin"], ["admin"], ["hr"])).toBeNull();
  });
});
