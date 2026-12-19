"use server";
import { audit, changes } from "@/lib/audit";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { EXIT_REASONS, EmployeeSchema, SECTIONS, type ExitReason, type Section } from "@/lib/employee-schema";
import { isIsoDate } from "@/lib/dates";
import { db, schema } from "@/db";
import { hashPassword, requirePermission } from "@/lib/auth";
import { DOC_KINDS, MAX_EMPLOYEE_DOC_BYTES, docMimeType, type DocKind } from "@/lib/employee-docs";

function raw(fd: FormData): Record<string, unknown> {
  const get = (k: string) => String(fd.get(k) ?? "");
  const upper = (k: string) => get(k).toUpperCase();
  return {
    empCode: get("empCode"),
    name: get("name"),
    email: get("email"),
    personalEmail: get("personalEmail"),
    phone: get("phone"),
    officialPhone: get("officialPhone"),
    category: get("category"),
    payrollStatus: get("payrollStatus"),
    status: get("status") || "active",
    designation: get("designation"),
    department: get("department"),
    dateOfJoining: get("dateOfJoining"),
    dateOfExit: get("dateOfExit"),
    dateOfBirth: get("dateOfBirth"),
    officeId: get("officeId") || null,
    employmentType: get("employmentType") || "permanent",
    probationEndDate: get("employmentType") === "probation" ? get("probationEndDate") : "",
    workMode: get("workMode") || "office",
    reportingManagerId: get("reportingManagerId") || null,
    gender: get("gender") || null,
    fatherOrSpouseName: get("fatherOrSpouseName"),
    address: get("address"),
    permanentAddress: get("permanentAddress"),
    emergencyContactName: get("emergencyContactName"),
    emergencyContactPhone: get("emergencyContactPhone"),
    pan: upper("pan"),
    uan: get("uan"),
    esiNumber: get("esiNumber"),
    bankName: get("bankName"),
    bankAccount: get("bankAccount").replace(/\s/g, ""),
    bankIfsc: upper("bankIfsc"),
    basic: get("basic") || 0,
    hra: get("hra") || 0,
    medical: get("medical") || 0,
    conveyance: get("conveyance") || 0,
    special: get("special") || 0,
    pfApplicable: fd.get("pfApplicable") === "on",
    esiMode: get("esiMode") || "auto",
    ptApplicable: fd.get("ptApplicable") === "on",
    tdsApplicable: fd.get("tdsApplicable") === "on",
    openingFy: get("openingFy") ? get("openingFy") : null,
    openingGross: get("openingGross") || 0,
    openingTds: get("openingTds") || 0,
  };
}

function parse(fd: FormData) {
  return EmployeeSchema.safeParse(raw(fd));
}

function fail(path: string, msg: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}error=${encodeURIComponent(msg)}`);
}

function uniqueViolation(e: unknown) {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.code === "23505" || err?.cause?.code === "23505";
}

export async function createEmployee(fd: FormData) {
  await requirePermission("employees");
  const r = parse(fd);
  if (!r.success) fail("/employees/new", r.error.issues[0].message);
  let id: number;
  try {
    const [row] = await db.insert(schema.employees).values(r.data).returning({ id: schema.employees.id });
    id = row.id;
    await audit("create", "employee", r.data.empCode, `Added employee ${r.data.name} (${r.data.empCode})`);
  } catch (e) {
    if (uniqueViolation(e)) fail("/employees/new", "That employee code is already used.");
    throw e;
  }
  revalidatePath("/employees");
  redirect(`/employees/${id}?ok=Employee+added`);
}

export async function updateEmployee(id: number, fd: FormData) {
  await requirePermission("employees");
  const path = `/employees/${id}`;
  const r = parse(fd);
  if (!r.success) fail(path, r.error.issues[0].message);
  const prev = await db.query.employees.findFirst({ where: eq(schema.employees.id, id) });
  try {
    await db
      .update(schema.employees)
      .set({ ...r.data, updatedAt: new Date() })
      .where(eq(schema.employees.id, id));
  } catch (e) {
    if (uniqueViolation(e)) fail(path, "That employee code is already used.");
    throw e;
  }
  if (prev) await audit("update", "employee", prev.empCode, `Edited ${prev.name}`, changes(prev, r.data, ["bankAccount", "pan", "uan", "esiNumber"]));
  revalidatePath("/employees");
  redirect(`${path}?ok=Saved`);
}

export async function setPortalAccess(id: number, fd: FormData) {
  await requirePermission("employees");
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
      await db.insert(schema.users).values({ email, passwordHash, role: "employee", roles: ["staff"], employeeId: id });
    }
  } catch (e) {
    if (uniqueViolation(e)) fail(path, "That login email is already used by another account.");
    throw e;
  }
  await audit(existing ? "update" : "create", "user", email, `${existing ? "Reset" : "Created"} employee login ${email}`);
  redirect(`${path}?ok=Portal+access+saved`);
}

const SECTION_SAVED: Record<Section, string> = {
  job: "Job details saved", work: "Work details saved", personal: "Personal details saved", salary: "Salary saved", bank: "Bank and ID numbers saved",
};

/** Saves one tab of the employee profile; other fields stay as they are. */
export async function updateEmployeeSection(id: number, section: Section, fd: FormData) {
  await requirePermission("employees");
  const path = `/employees/${id}?tab=${section}`;
  const current = await db.query.employees.findFirst({ where: eq(schema.employees.id, id) });
  if (!current) fail("/employees", "Employee not found.");
  const incoming = raw(fd);
  const merged: Record<string, unknown> = { ...current };
  for (const k of SECTIONS[section]) merged[k] = incoming[k];
  const r = EmployeeSchema.safeParse(merged);
  if (!r.success) fail(path, r.error.issues[0].message);
  if (r.data.reportingManagerId === id) fail(path, "Someone can't report to themselves.");
  if (r.data.employmentType !== "probation") r.data.probationEndDate = null;
  try {
    await db.update(schema.employees).set({ ...r.data, updatedAt: new Date() }).where(eq(schema.employees.id, id));
    const diff = changes(current, r.data, ["bankAccount", "pan", "uan", "esiNumber"]);
    if (Object.keys(diff).length) await audit("update", "employee", current.empCode, `Edited ${current.name}: ${section}`, diff);
  } catch (e) {
    if (uniqueViolation(e)) fail(path, "That employee code is already used.");
    throw e;
  }
  revalidatePath("/employees");
  redirect(`${path}&ok=${encodeURIComponent(SECTION_SAVED[section])}`);
}

/** Records that someone has left: reason, last working day, notes; turns off their login. */
export async function recordExit(id: number, fd: FormData) {
  const session = await requirePermission("employees");
  const path = `/employees/${id}/exit`;
  const e = await db.query.employees.findFirst({ where: eq(schema.employees.id, id) });
  if (!e) fail("/employees", "Employee not found.");
  const reason = String(fd.get("exitReason") ?? "");
  const lastDay = String(fd.get("dateOfExit") ?? "");
  const note = String(fd.get("exitNote") ?? "").trim() || null;
  if (!(reason in EXIT_REASONS)) fail(path, "Pick why they are leaving.");
  if (!isIsoDate(lastDay)) fail(path, "Enter their last working day.");
  if (e.dateOfJoining && lastDay < e.dateOfJoining) fail(path, "The last working day is before their date of joining.");
  if (reason === "other" && !note) fail(path, "Add a short note saying why they left.");
  const holdFinalPay = fd.get("holdFinalPay") === "on";
  await db.update(schema.employees).set({
    status: "exited", dateOfExit: lastDay, exitReason: reason, exitNote: note, holdFinalPay,
    exitRecordedBy: session.name || session.email, exitRecordedAt: new Date(), updatedAt: new Date(),
  }).where(eq(schema.employees.id, id));
  // People who report to them now report to nobody until HR picks someone.
  await db.update(schema.employees).set({ reportingManagerId: null }).where(eq(schema.employees.reportingManagerId, id));
  if (fd.get("disableLogin") === "on") {
    await db.update(schema.users).set({ active: false }).where(eq(schema.users.employeeId, id));
  }
  await audit("exit", "employee", e.empCode, `Recorded exit of ${e.name}: ${EXIT_REASONS[reason as ExitReason]}, last day ${lastDay}`,
    { reason, lastDay, note, holdFinalPay });
  revalidatePath("/employees");
  revalidatePath("/");
  redirect(`/employees/${id}?ok=${encodeURIComponent(`${e.name} is marked as left`)}`);
}

/** Puts a person who left back on the active list (rejoined, or the exit was a mistake). */
export async function undoExit(id: number) {
  await requirePermission("employees");
  const e = await db.query.employees.findFirst({ where: eq(schema.employees.id, id) });
  if (!e) fail("/employees", "Employee not found.");
  await db.update(schema.employees).set({
    status: "active", dateOfExit: null, exitReason: null, exitNote: null, holdFinalPay: false,
    exitRecordedBy: null, exitRecordedAt: null, updatedAt: new Date(),
  }).where(eq(schema.employees.id, id));
  await audit("update", "employee", e.empCode, `Moved ${e.name} back to working here`, { previousReason: e.exitReason, previousLastDay: e.dateOfExit });
  revalidatePath("/employees");
  redirect(`/employees/${id}?ok=${encodeURIComponent(`${e.name} is back on the active list. Turn their login on again under Login if needed.`)}`);
}

/** Releases (or holds) the final salary of someone who has left. */
export async function setFinalPayHold(id: number, hold: boolean) {
  await requirePermission("payroll");
  const e = await db.query.employees.findFirst({ where: eq(schema.employees.id, id) });
  if (!e) fail("/employees", "Employee not found.");
  await db.update(schema.employees).set({ holdFinalPay: hold, updatedAt: new Date() }).where(eq(schema.employees.id, id));
  await audit("update", "employee", e.empCode, `${hold ? "Held" : "Released"} final pay of ${e.name}`);
  redirect(`/employees/${id}?ok=${encodeURIComponent(hold ? "Final pay is on hold" : "Final pay released; it will be in the next payroll you calculate")}`);
}

/** Stores a file (ID proof, letter, certificate) on the employee's record. */
export async function uploadEmployeeDocument(id: number, fd: FormData) {
  const session = await requirePermission("employees");
  const path = `/employees/${id}?tab=documents`;
  const kind = String(fd.get("kind") ?? "");
  const file = fd.get("file");
  const note = String(fd.get("note") ?? "").trim().slice(0, 200) || null;
  if (!(kind in DOC_KINDS)) redirect(`${path}&error=${encodeURIComponent("Pick what kind of document this is.")}`);
  if (!(file instanceof File) || file.size === 0) redirect(`${path}&error=${encodeURIComponent("Choose a file to upload.")}`);
  const f = file as File;
  const mime = docMimeType(f.name);
  if (!mime) redirect(`${path}&error=${encodeURIComponent("Upload a PDF, photo (JPG, PNG, WebP) or Word file.")}`);
  if (f.size > MAX_EMPLOYEE_DOC_BYTES) redirect(`${path}&error=${encodeURIComponent("The file is bigger than 4 MB. Scan it at a lower quality or as a PDF.")}`);
  const e = await db.query.employees.findFirst({ where: eq(schema.employees.id, id) });
  if (!e) redirect("/employees");
  await db.insert(schema.employeeDocuments).values({
    employeeId: id, kind, fileName: f.name.slice(0, 200), mimeType: mime!, size: f.size,
    data: Buffer.from(await f.arrayBuffer()), note, uploadedBy: session.name || session.email,
  });
  await audit("create", "employee_document", e!.empCode, `Uploaded ${DOC_KINDS[kind as DocKind]} for ${e!.name}`, { file: f.name });
  revalidatePath(`/employees/${id}`);
  redirect(`${path}&ok=${encodeURIComponent("Document uploaded")}`);
}

export async function deleteEmployeeDocument(docId: number) {
  await requirePermission("employees");
  const [d] = await db.delete(schema.employeeDocuments).where(eq(schema.employeeDocuments.id, docId))
    .returning({ employeeId: schema.employeeDocuments.employeeId, kind: schema.employeeDocuments.kind, fileName: schema.employeeDocuments.fileName });
  if (!d) redirect("/employees");
  await audit("delete", "employee_document", d.employeeId, `Removed ${DOC_KINDS[d.kind as DocKind] ?? d.kind} (${d.fileName})`);
  revalidatePath(`/employees/${d.employeeId}`);
  redirect(`/employees/${d.employeeId}?tab=documents&ok=${encodeURIComponent("Document removed")}`);
}
