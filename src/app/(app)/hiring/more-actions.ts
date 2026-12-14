"use server";
/** Interview changes, reminders, hiring tasks, joining documents and bulk stage moves. */
import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { allowed, requirePermission, requireSession } from "@/lib/auth";
import { isIsoDate } from "@/lib/dates";
import { DEFAULT_DOCUMENTS, MAX_DOC_BYTES } from "@/lib/hiring/documents";
import { panelOptions } from "@/lib/hiring/panel";
import { logEvent, moveApplication } from "@/lib/hiring/service";
import { dateTimeIst } from "./fmt";

const { interviews, applications, candidates, hiringStages, hiringTasks, candidateDocuments } = schema;

function go(path: string, kind: "ok" | "error", msg: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}`);
}
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const optStr = (fd: FormData, k: string) => str(fd, k) || null;
/** Only same-site paths may be used as a return address. */
const safeBack = (v: string, fallback: string) => (v.startsWith("/") && !v.startsWith("//") ? v : fallback);

async function candidateOfInterview(interviewId: number) {
  const [row] = await db.select({ iv: interviews, candidateId: applications.candidateId })
    .from(interviews).innerJoin(applications, eq(interviews.applicationId, applications.id))
    .where(eq(interviews.id, interviewId));
  return row;
}

/* ───────── Interviews: reschedule, delete, reminders ───────── */

export async function rescheduleInterview(interviewId: number, fd: FormData) {
  const s = await requirePermission("hiring");
  const row = await candidateOfInterview(interviewId);
  if (!row) go("/hiring/interviews", "error", "That interview no longer exists.");
  const path = `/hiring/candidates/${row.candidateId}`;
  const date = str(fd, "date");
  const time = str(fd, "time");
  if (!isIsoDate(date) || !/^\d{2}:\d{2}$/.test(time)) go(path, "error", "Pick the new date and time.");
  // Times are entered in India time.
  const scheduledAt = new Date(`${date}T${time}:00+05:30`);
  if (Number.isNaN(scheduledAt.getTime())) go(path, "error", "That date or time doesn't look right.");
  const allowedPanel = new Set((await panelOptions()).map((p) => p.id));
  const panelUserIds = [...new Set(fd.getAll("panel").map(Number))].filter((n) => allowedPanel.has(n));
  const mode = str(fd, "mode");
  const dur = Number(str(fd, "durationMin"));
  const moved = scheduledAt.getTime() !== row.iv.scheduledAt.getTime();
  await db.update(interviews).set({
    round: str(fd, "round") || row.iv.round,
    scheduledAt,
    durationMin: Number.isInteger(dur) && dur > 0 && dur <= 600 ? dur : row.iv.durationMin,
    mode: (["in_person", "phone", "video"].includes(mode) ? mode : row.iv.mode) as "in_person" | "phone" | "video",
    location: optStr(fd, "location"),
    interviewers: optStr(fd, "interviewers"),
    panelUserIds,
    status: "scheduled",
    // A new time needs a new reminder.
    remindedAt: moved ? null : row.iv.remindedAt,
  }).where(eq(interviews.id, interviewId));
  await logEvent({
    candidateId: row.candidateId, applicationId: row.iv.applicationId, type: "interview",
    text: moved
      ? `${row.iv.round} rescheduled from ${dateTimeIst(row.iv.scheduledAt)} to ${dateTimeIst(scheduledAt)}`
      : `${row.iv.round}: details updated`,
    userEmail: s.email,
  });
  revalidatePath("/hiring", "layout");
  revalidatePath("/interviews");
  if (moved) go(`${path}?email=interview&interview=${interviewId}`, "ok", "Interview moved. Send the candidate the new time below, and the new calendar invite.");
  go(path, "ok", "Interview updated.");
}

export async function deleteInterview(interviewId: number) {
  const s = await requirePermission("hiring");
  const row = await candidateOfInterview(interviewId);
  if (!row) go("/hiring/interviews", "error", "That interview no longer exists.");
  await db.delete(interviews).where(eq(interviews.id, interviewId));
  await logEvent({
    candidateId: row.candidateId, applicationId: row.iv.applicationId, type: "interview",
    text: `${row.iv.round} on ${dateTimeIst(row.iv.scheduledAt)} deleted (with its feedback)`, userEmail: s.email,
  });
  revalidatePath("/hiring", "layout");
  revalidatePath("/interviews");
  go(`/hiring/candidates/${row.candidateId}`, "ok", "Interview deleted.");
}

/** Called when HR opens a reminder (email or WhatsApp). Sending itself happens in HR's own app. */
export async function markReminded(interviewId: number, who: "candidate" | "panel") {
  const s = await requirePermission("hiring");
  const row = await candidateOfInterview(interviewId);
  if (!row) return;
  await db.update(interviews).set({ remindedAt: new Date() }).where(eq(interviews.id, interviewId));
  await logEvent({
    candidateId: row.candidateId, applicationId: row.iv.applicationId, type: "email",
    text: `Reminder opened for the ${who === "panel" ? "interview panel" : "candidate"}: ${row.iv.round} on ${dateTimeIst(row.iv.scheduledAt)}`,
    userEmail: s.email,
  });
  revalidatePath("/hiring/interviews");
}

/* ───────── Tasks ───────── */

/** Who tasks can be given to: active Admin, HR and Manager logins. */
async function assignable() {
  return new Set((await panelOptions()).map((p) => p.id));
}

export async function addTask(fd: FormData) {
  const s = await requirePermission("hiring");
  const back = safeBack(str(fd, "back"), "/hiring/tasks");
  const title = str(fd, "title").slice(0, 200);
  if (!title) go(back, "error", "Write what needs doing.");
  const due = str(fd, "dueDate");
  if (due && !isIsoDate(due)) go(back, "error", "That due date doesn't look right.");
  const a = Number(str(fd, "assignee")) || null;
  const assigneeUserId = a && (await assignable()).has(a) ? a : null;
  const cid = Number(str(fd, "candidateId")) || null;
  if (cid) {
    const [c] = await db.select({ id: candidates.id }).from(candidates).where(eq(candidates.id, cid));
    if (!c) go(back, "error", "That candidate no longer exists.");
  }
  const [t] = await db.insert(hiringTasks).values({
    title, notes: optStr(fd, "notes"), dueDate: due || null, assigneeUserId, candidateId: cid, createdBy: s.email,
  }).returning({ id: hiringTasks.id });
  if (cid) await logEvent({ candidateId: cid, type: "note", text: `Task added: ${title}${due ? ` (due ${due})` : ""}`, userEmail: s.email });
  else await audit("create", "hiring_task", t.id, `Task added: ${title}`);
  revalidatePath("/hiring", "layout");
  revalidatePath("/");
  go(back, "ok", "Task added.");
}

/** HR can tick any task; a manager only the ones given to them. */
export async function setTaskDone(taskId: number, done: boolean, back: string) {
  const s = await requireSession();
  const [t] = await db.select().from(hiringTasks).where(eq(hiringTasks.id, taskId));
  const to = safeBack(back, "/hiring/tasks");
  if (!t) go(to, "error", "That task no longer exists.");
  if (!allowed(s, "hiring") && t.assigneeUserId !== s.userId) go(to, "error", "This task isn't yours.");
  await db.update(hiringTasks).set(done ? { doneAt: new Date(), doneBy: s.email } : { doneAt: null, doneBy: null }).where(eq(hiringTasks.id, taskId));
  if (t.candidateId) await logEvent({ candidateId: t.candidateId, type: "note", text: `Task ${done ? "done" : "reopened"}: ${t.title}`, userEmail: s.email });
  else await audit("update", "hiring_task", taskId, `Task ${done ? "done" : "reopened"}: ${t.title}`);
  revalidatePath("/hiring", "layout");
  revalidatePath("/interviews");
  revalidatePath("/");
  go(to, "ok", done ? "Task done." : "Task reopened.");
}

export async function deleteTask(taskId: number, back: string) {
  await requirePermission("hiring");
  const [t] = await db.delete(hiringTasks).where(eq(hiringTasks.id, taskId)).returning();
  if (t) await audit("delete", "hiring_task", taskId, `Task deleted: ${t.title}`);
  revalidatePath("/hiring", "layout");
  revalidatePath("/");
  go(safeBack(back, "/hiring/tasks"), "ok", "Task deleted.");
}

/* ───────── Joining documents ───────── */

export async function startDocumentChecklist(candidateId: number) {
  const s = await requirePermission("hiring");
  const existing = await db.select({ name: candidateDocuments.name }).from(candidateDocuments).where(eq(candidateDocuments.candidateId, candidateId));
  const have = new Set(existing.map((d) => d.name.toLowerCase()));
  const add = DEFAULT_DOCUMENTS.filter((n) => !have.has(n.toLowerCase()));
  if (add.length) await db.insert(candidateDocuments).values(add.map((name) => ({ candidateId, name })));
  await logEvent({ candidateId, type: "note", text: "Joining documents checklist started", userEmail: s.email });
  revalidatePath(`/hiring/candidates/${candidateId}`);
  go(`/hiring/candidates/${candidateId}#documents`, "ok", "Checklist added. Tick each document as it comes in.");
}

export async function addDocumentItem(candidateId: number, fd: FormData) {
  await requirePermission("hiring");
  const name = str(fd, "name").slice(0, 120);
  if (!name) go(`/hiring/candidates/${candidateId}#documents`, "error", "Name the document.");
  await db.insert(candidateDocuments).values({ candidateId, name });
  revalidatePath(`/hiring/candidates/${candidateId}`);
  go(`/hiring/candidates/${candidateId}#documents`, "ok", "Document added to the checklist.");
}

/** Marks a document received, optionally with a scan or photo of it. */
export async function receiveDocument(docId: number, fd: FormData) {
  const s = await requirePermission("hiring");
  const [d] = await db.select({ id: candidateDocuments.id, candidateId: candidateDocuments.candidateId, name: candidateDocuments.name })
    .from(candidateDocuments).where(eq(candidateDocuments.id, docId));
  if (!d) go("/hiring/candidates", "error", "That document no longer exists.");
  const path = `/hiring/candidates/${d.candidateId}#documents`;
  const file = fd.get("file");
  const upd: Partial<typeof candidateDocuments.$inferInsert> = { receivedAt: new Date(), receivedBy: s.email, note: optStr(fd, "note") };
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_DOC_BYTES) go(path, "error", "That file is over 4 MB. Take a smaller photo or scan.");
    const buf = Buffer.from(await file.arrayBuffer());
    Object.assign(upd, { fileName: file.name.slice(0, 200), mimeType: file.type || "application/octet-stream", size: buf.length, data: buf });
  }
  await db.update(candidateDocuments).set(upd).where(eq(candidateDocuments.id, docId));
  await logEvent({ candidateId: d.candidateId, type: "note", text: `Document received: ${d.name}${upd.fileName ? " (file attached)" : ""}`, userEmail: s.email });
  revalidatePath(`/hiring/candidates/${d.candidateId}`);
  go(path, "ok", `${d.name} marked received.`);
}

export async function undoDocument(docId: number) {
  const s = await requirePermission("hiring");
  const [d] = await db.update(candidateDocuments)
    .set({ receivedAt: null, receivedBy: null, fileName: null, mimeType: null, size: null, data: null })
    .where(eq(candidateDocuments.id, docId)).returning({ candidateId: candidateDocuments.candidateId, name: candidateDocuments.name });
  if (!d) go("/hiring/candidates", "error", "That document no longer exists.");
  await logEvent({ candidateId: d.candidateId, type: "note", text: `Document marked not received: ${d.name}`, userEmail: s.email });
  revalidatePath(`/hiring/candidates/${d.candidateId}`);
  go(`/hiring/candidates/${d.candidateId}#documents`, "ok", "Marked not received.");
}

export async function removeDocumentItem(docId: number) {
  const s = await requirePermission("hiring");
  const [d] = await db.delete(candidateDocuments).where(eq(candidateDocuments.id, docId))
    .returning({ candidateId: candidateDocuments.candidateId, name: candidateDocuments.name });
  if (!d) go("/hiring/candidates", "error", "That document no longer exists.");
  await logEvent({ candidateId: d.candidateId, type: "note", text: `Removed from documents checklist: ${d.name}`, userEmail: s.email });
  revalidatePath(`/hiring/candidates/${d.candidateId}`);
  go(`/hiring/candidates/${d.candidateId}#documents`, "ok", "Removed from the checklist.");
}

/* ───────── Bulk stage moves ───────── */

export async function bulkMove(jobId: number, fd: FormData) {
  const s = await requirePermission("hiring");
  const base = `/hiring/jobs/${jobId}?view=bulk`;
  const ids = [...new Set(fd.getAll("appId").map(Number).filter(Boolean))];
  const stageId = Number(str(fd, "stageId"));
  if (!ids.length) go(base, "error", "Tick at least one candidate.");
  const [stage] = await db.select().from(hiringStages).where(eq(hiringStages.id, stageId));
  if (!stage) go(base, "error", "Pick the stage to move them to.");
  // Only applications that belong to this job.
  const apps = await db.select({ id: applications.id }).from(applications)
    .where(and(eq(applications.jobId, jobId), inArray(applications.id, ids)));
  const reason = stage.kind === "rejected" ? optStr(fd, "reason") : null;
  for (const a of apps) await moveApplication(a.id, stageId, s.email, reason);
  revalidatePath("/hiring", "layout");
  const done = `${apps.length} candidate${apps.length === 1 ? "" : "s"} moved to ${stage.name}.`;
  if (stage.kind === "rejected") {
    go(`/hiring/jobs/${jobId}?view=bulk&notify=${apps.map((a) => a.id).join(".")}`, "ok", `${done} Let them know below.`);
  }
  go(base, "ok", done);
}
