"use server";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { EmployeeSchema } from "@/lib/employee-schema";
import { db, schema } from "@/db";
import { hashPassword, requireAdmin } from "@/lib/auth";

function parse(fd: FormData) {
  const get = (k: string) => String(fd.get(k) ?? "");
  const upper = (k: string) => get(k).toUpperCase();
  return EmployeeSchema.safeParse({
    empCode: get("empCode"),
    name: get("name"),
    email: get("email"),
    phone: get("phone"),
    category: get("category"),
    payrollStatus: get("payrollStatus"),
    status: get("status") || "active",
    designation: get("designation"),
    department: get("department"),
    dateOfJoining: get("dateOfJoining"),
    dateOfExit: get("dateOfExit"),
    dateOfBirth: get("dateOfBirth"),
    pan: upper("pan"),
    uan: get("uan"),
    esiNumber: get("esiNumber"),
    bankAccount: get("bankAccount"),
    bankIfsc: upper("bankIfsc"),
    basic: get("basic") || 0,
    hra: get("hra") || 0,
    special: get("special") || 0,
    pfApplicable: fd.get("pfApplicable") === "on",
    esiMode: get("esiMode") || "auto",
    ptApplicable: fd.get("ptApplicable") === "on",
    tdsApplicable: fd.get("tdsApplicable") === "on",
    openingFy: get("openingFy") ? get("openingFy") : null,
    openingGross: get("openingGross") || 0,
    openingTds: get("openingTds") || 0,
  });
}

function fail(path: string, msg: string): never {
  redirect(`${path}?error=${encodeURIComponent(msg)}`);
}

function uniqueViolation(e: unknown) {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.code === "23505" || err?.cause?.code === "23505";
}

export async function createEmployee(fd: FormData) {
  await requireAdmin();
  const r = parse(fd);
  if (!r.success) fail("/employees/new", r.error.issues[0].message);
  let id: number;
  try {
    const [row] = await db.insert(schema.employees).values(r.data).returning({ id: schema.employees.id });
    id = row.id;
  } catch (e) {
    if (uniqueViolation(e)) fail("/employees/new", "That employee code is already used.");
    throw e;
  }
  revalidatePath("/employees");
  redirect(`/employees/${id}?ok=Employee+added`);
}

export async function updateEmployee(id: number, fd: FormData) {
  await requireAdmin();
  const path = `/employees/${id}`;
  const r = parse(fd);
  if (!r.success) fail(path, r.error.issues[0].message);
  try {
    await db
      .update(schema.employees)
      .set({ ...r.data, updatedAt: new Date() })
      .where(eq(schema.employees.id, id));
  } catch (e) {
    if (uniqueViolation(e)) fail(path, "That employee code is already used.");
    throw e;
  }
  revalidatePath("/employees");
  redirect(`${path}?ok=Saved`);
}

export async function setPortalAccess(id: number, fd: FormData) {
  await requireAdmin();
  const path = `/employees/${id}`;
  const email = String(fd.get("loginEmail") ?? "").trim().toLowerCase();
  const password = String(fd.get("loginPassword") ?? "");
  if (!/^\S+@\S+\.\S+$/.test(email)) fail(path, "Enter a valid login email.");
  if (password.length < 8) fail(path, "Password must be at least 8 characters.");
  const passwordHash = await hashPassword(password);
  const existing = await db.query.users.findFirst({ where: eq(schema.users.employeeId, id) });
  try {
    if (existing) {
      await db.update(schema.users).set({ email, passwordHash }).where(eq(schema.users.id, existing.id));
    } else {
      await db.insert(schema.users).values({ email, passwordHash, role: "employee", employeeId: id });
    }
  } catch (e) {
    if (uniqueViolation(e)) fail(path, "That login email is already used by another account.");
    throw e;
  }
  redirect(`${path}?ok=Portal+access+saved`);
}
