import { describe, expect, it } from "vitest";
import { planStaffLogins, tempPassword } from "./staff-logins";

const emp = (id: number, email: string | null, extra: Partial<{ status: string; reportingManagerId: number | null }> = {}) => ({
  id, name: `E${id}`, empCode: `EH${id}`, email, status: "active", reportingManagerId: null, ...extra,
});

describe("planStaffLogins", () => {
  it("makes staff logins for current staff with an email and no login", () => {
    const p = planStaffLogins([emp(1, "A@ezyhelpers.com"), emp(2, null), emp(3, "c@x.com", { status: "exited" })], []);
    expect(p.create).toEqual([{ employeeId: 1, name: "E1", empCode: "EH1", email: "a@ezyhelpers.com", roles: ["staff"] }]);
    expect(p.noEmail.map((e) => e.id)).toEqual([2]);
  });

  it("skips people who already have a login, and flags emails used by another login", () => {
    const users = [{ id: 9, email: "a@x.com", employeeId: 1, roles: ["staff"], active: true }, { id: 10, email: "hr@x.com", employeeId: null, roles: ["hr"], active: true }];
    const p = planStaffLogins([emp(1, "a@x.com"), emp(2, "HR@x.com")], users);
    expect(p.create).toEqual([]);
    expect(p.emailTaken.map((e) => e.id)).toEqual([2]);
  });

  it("does not make two logins with the same email", () => {
    const p = planStaffLogins([emp(1, "same@x.com"), emp(2, "same@x.com")], []);
    expect(p.create.map((c) => c.employeeId)).toEqual([1]);
    expect(p.emailTaken.map((e) => e.id)).toEqual([2]);
  });

  it("gives the Manager role to anyone with people reporting to them", () => {
    const p = planStaffLogins([emp(1, "boss@x.com"), emp(2, "a@x.com", { reportingManagerId: 1 })], []);
    expect(p.create.find((c) => c.employeeId === 1)?.roles).toEqual(["manager", "staff"]);
    expect(p.create.find((c) => c.employeeId === 2)?.roles).toEqual(["staff"]);
  });

  it("lists existing logins that have reports but no Manager role", () => {
    const users = [{ id: 5, email: "boss@x.com", employeeId: 1, roles: ["staff"], active: true }];
    const p = planStaffLogins([emp(1, "boss@x.com"), emp(2, "a@x.com", { reportingManagerId: 1 }), emp(3, "b@x.com", { reportingManagerId: 1 })], users);
    expect(p.needManager).toEqual([{ userId: 5, name: "E1", reports: 2 }]);
  });

  it("ignores reports who have left", () => {
    const users = [{ id: 5, email: "boss@x.com", employeeId: 1, roles: ["staff"], active: true }];
    const p = planStaffLogins([emp(1, "boss@x.com"), emp(2, "a@x.com", { reportingManagerId: 1, status: "exited" })], users);
    expect(p.needManager).toEqual([]);
  });
});

describe("tempPassword", () => {
  it("is the asked length and avoids look-alikes", () => {
    let i = 0;
    const pw = tempPassword(() => i++ % 7, 12);
    expect(pw).toHaveLength(12);
    expect(pw).not.toMatch(/[il1oO0]/);
  });
});
