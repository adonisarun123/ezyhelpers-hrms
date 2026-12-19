"use server";
import { audit, changes } from "@/lib/audit";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { EXIT_REASONS, EmployeeSchema, SECTIONS, type ExitReason, type Section } from "@/lib/employee-schema";
import { isIsoDate } from "@/lib/dates";
import { db, schema } from "@/db";
import { hashPassword, requirePermission } from "@/lib/auth";
import { DOC_KINDS, MAX_COMBINED_DOC_BYTES, MAX_EMPLOYEE_DOC_BYTES, canCombine, docMimeType, type DocKind } from "@/lib/employee-docs";
import { combineToPdf, type DocPart } from "@/lib/doc-combine";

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

/** Reads the uploaded files, checking type and total size. Returns an error message instead when something is wrong. */
async function readUploads(fd: FormData): Promise<DocPart[] | string> {
  const files = fd.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return "Choose at least one file to upload.";
  if (files.length > 20) return "Upload up to 20 files at a time.";
  const total = files.reduce((a, f) => a + f.size, 0);
  if (total > MAX_EMPLOYEE_DOC_BYTES) return "The files add up to more than 4 MB. Upload fewer at a time, or scan them at a lower quality.";
  const parts: DocPart[] = [];
  for (const f of files) {
    const mime = docMimeType(f.name);
    if (!mime) return `${f.name}: upload a PDF, photo (JPG, PNG, WebP) or Word file.`;
    parts.push({ name: f.name.slice(0, 200), mime, bytes: new Uint8Array(await f.arrayBuffer()) });
  }
  if (parts.length > 1) {
    const bad = parts.find((p) => !canCombine(p.mime));
    if (bad) return `${bad.name} can't be joined with other files. Several files are joined into one PDF, so use PDFs or JPG/PNG photos, or upload ${bad.name} on its own.`;
  }
  return parts;
}

/**
 * Stores a document on the employee's record. Several files (Aadhaar front and
 * back, a set of payslips, all education certificates) are joined into one PDF.
 */
export async function uploadEmployeeDocument(id: number, fd: FormData) {
  const session = await requirePermission("employees");
  const path = `/employees/${id}?tab=documents`;
  const fail = (m: string): never => redirect(`${path}&error=${encodeURIComponent(m)}`);
  const kind = String(fd.get("kind") ?? "");
  const note = String(fd.get("note") ?? "").trim().slice(0, 200) || null;
  if (!(kind in DOC_KINDS)) fail("Pick what kind of document this is.");
  const parts = await readUploads(fd);
  if (typeof parts === "string") fail(parts);
  const list = parts as DocPart[];
  const e = await db.query.employees.findFirst({ where: eq(schema.employees.id, id) });
  if (!e) redirect("/employees");
  const label = DOC_KINDS[kind as DocKind];
  let stored = { fileName: list[0].name, mimeType: list[0].mime, bytes: list[0].bytes };
  if (list.length > 1) {
    try {
      const c = await combineToPdf(list, `${label} - ${e!.name}`);
      stored = { fileName: `${label.replace(/[^\w ]+/g, "").trim()} - ${e!.empCode}.pdf`, mimeType: "application/pdf", bytes: c.bytes };
    } catch (err) {
      fail((err as Error).message);
    }
    if (stored.bytes.length > MAX_COMBINED_DOC_BYTES) fail("The joined PDF is over 4 MB. Upload fewer files at a time.");
  }
  await db.insert(schema.employeeDocuments).values({
    employeeId: id, kind, fileName: stored.fileName, mimeType: stored.mimeType, size: stored.bytes.length,
    data: Buffer.from(stored.bytes), note, uploadedBy: session.name || session.email,
  });
  await audit("create", "employee_document", e!.empCode, `Uploaded ${label} for ${e!.name}`, { files: list.map((p) => p.name) });
  revalidatePath(`/employees/${id}`);
  redirect(`${path}&ok=${encodeURIComponent(list.length > 1 ? `${list.length} files joined into one ${label} PDF` : "Document uploaded")}`);
}

/** Adds more pages (PDFs or photos) to the end of a document that is a PDF or a photo. */
export async function addPagesToDocument(docId: number, fd: FormData) {
  await requirePermission("employees");
  const d = await db.query.employeeDocuments.findFirst({ where: eq(schema.employeeDocuments.id, docId) });
  if (!d) redirect("/employees");
  const path = `/employees/${d!.employeeId}?tab=documents`;
  const fail = (m: string): never => redirect(`${path}&error=${encodeURIComponent(m)}`);
  if (!canCombine(d!.mimeType)) fail("Pages can only be added to a PDF or a photo. Upload this as a new document instead.");
  const parts = await readUploads(fd);
  if (typeof parts === "string") fail(parts);
  const list = parts as DocPart[];
  const bad = list.find((p) => !canCombine(p.mime));
  if (bad) fail(`${bad.name} can't be added as pages. Use PDFs or JPG/PNG photos.`);
  const label = DOC_KINDS[d!.kind as DocKind] ?? d!.kind;
  let bytes: Uint8Array = new Uint8Array();
  try {
    bytes = (await combineToPdf([{ name: d!.fileName, mime: d!.mimeType, bytes: new Uint8Array(d!.data) }, ...list], label)).bytes;
  } catch (err) {
    fail((err as Error).message);
  }
  if (bytes.length > MAX_COMBINED_DOC_BYTES) fail("With these pages the document would be over 4 MB. Upload the extra pages as a separate document.");
  const fileName = d!.mimeType === "application/pdf" ? d!.fileName : `${d!.fileName.replace(/\.[^.]+$/, "")}.pdf`;
  await db.update(schema.employeeDocuments)
    .set({ data: Buffer.from(bytes), size: bytes.length, mimeType: "application/pdf", fileName })
    .where(eq(schema.employeeDocuments.id, docId));
  await audit("update", "employee_document", d!.employeeId, `Added ${list.length} file(s) to ${label}`, { files: list.map((p) => p.name) });
  revalidatePath(`/employees/${d!.employeeId}`);
  redirect(`${path}&ok=${encodeURIComponent(`Added to ${label}`)}`);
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
