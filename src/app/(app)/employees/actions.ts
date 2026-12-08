"use server";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import { hashPassword, requireAdmin } from "@/lib/auth";

const opt = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .nullable();
const money = z.coerce.number().int().min(0).max(10_000_000);

const EmployeeSchema = z.object({
  empCode: z.string().trim().min(1, "Employee code is required"),
  name: z.string().trim().min(1, "Name is required"),
  email: opt,
  phone: opt,
  category: z.enum(["office_staff", "field_helper"]),
  payrollStatus: z.enum(["on_payroll", "off_payroll"]),
  status: z.enum(["active", "exited"]),
  designation: opt,
  department: opt,
  dateOfJoining: opt,
  dateOfExit: opt,
  dateOfBirth: opt,
  pan: opt.refine((v) => v === null || /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(v), "PAN should look like ABCDE1234F"),
  uan: opt.refine((v) => v === null || /^\d{12}$/.test(v), "UAN should be 12 digits"),
  esiNumber: opt,
  bankAccount: opt,
  bankIfsc: opt.refine((v) => v === null || /^[A-Z]{4}0[A-Z0-9]{6}$/.test(v), "IFSC should look like HDFC0001234"),
  basic: money,
  hra: money,
  special: money,
  pfApplicable: z.boolean(),
  esiMode: z.enum(["auto", "yes", "no"]),
  ptApplicable: z.boolean(),
  tdsApplicable: z.boolean(),
  openingFy: z.coerce.number().int().min(2020).max(2100).nullable(),
  openingGross: money,
  openingTds: money,
});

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
