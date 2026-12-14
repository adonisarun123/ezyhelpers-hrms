"use server";
import { and, asc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import { allowed, requirePermission, requireSession } from "@/lib/auth";
import { audit, changes } from "@/lib/audit";
import { cleanScores, parseScorecard } from "@/lib/hiring/feedback";
import { isOnPanel, panelOptions } from "@/lib/hiring/panel";
import { emailKey, phoneKey, splitList } from "@/lib/hiring/keys";
import {
  addToJob, findDuplicates, ingestCv, logEvent, mergeCandidates, moveApplication, type IngestResult,
} from "@/lib/hiring/service";

const { jobOpenings, candidates, applications, interviews, interviewFeedback, offers, hiringStages, candidateSources, emailTemplates } = schema;

function go(path: string, kind: "ok" | "error", msg: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}`);
}
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const optStr = (fd: FormData, k: string) => str(fd, k) || null;
const optNum = (fd: FormData, k: string) => {
  const v = str(fd, k).replace(/[,₹\s]/g, "");
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const optInt = (fd: FormData, k: string) => {
  const n = optNum(fd, k);
  return n === null ? null : Math.round(n);
};

/* ───────── Jobs ───────── */

const JobSchema = z.object({
  title: z.string().min(2, "Enter the job title."),
  department: z.string().nullable(),
  location: z.string().nullable(),
  category: z.enum(["office_staff", "field_helper"]),
  employmentType: z.string().min(1),
  openings: z.number().int().min(1, "Openings must be at least 1."),
  experienceMin: z.number().min(0).nullable(),
  experienceMax: z.number().min(0).nullable(),
  salaryMin: z.number().int().min(0).nullable(),
  salaryMax: z.number().int().min(0).nullable(),
  description: z.string().nullable(),
  skills: z.array(z.string()),
  hiringManager: z.string().nullable(),
  scorecard: z.array(z.string()),
  status: z.enum(["draft", "open", "on_hold", "closed"]),
  publicApply: z.boolean(),
  targetDate: z.string().nullable(),
});

function parseJob(fd: FormData) {
  return JobSchema.safeParse({
    title: str(fd, "title"),
    department: optStr(fd, "department"),
    location: optStr(fd, "location"),
    category: str(fd, "category") || "office_staff",
    employmentType: str(fd, "employmentType") || "Full time",
    openings: optInt(fd, "openings") ?? 1,
    experienceMin: optNum(fd, "experienceMin"),
    experienceMax: optNum(fd, "experienceMax"),
    salaryMin: optInt(fd, "salaryMin"),
    salaryMax: optInt(fd, "salaryMax"),
    description: optStr(fd, "description"),
    skills: splitList(str(fd, "skills")),
    hiringManager: optStr(fd, "hiringManager"),
    scorecard: parseScorecard(str(fd, "scorecard")),
    status: str(fd, "status") || "open",
    publicApply: fd.get("publicApply") === "on",
    targetDate: optStr(fd, "targetDate"),
  });
}

export async function createJob(fd: FormData) {
  await requirePermission("hiring");
  const r = parseJob(fd);
  if (!r.success) go("/hiring/jobs/new", "error", r.error.issues[0].message);
  const [row] = await db.insert(jobOpenings).values(r.data).returning({ id: jobOpenings.id });
  await audit("create", "hiring_job", row.id, `Created job ${r.data.title}`);
  revalidatePath("/hiring");
  go(`/hiring/jobs/${row.id}`, "ok", "Job created. Upload CVs or add candidates to start the pipeline.");
}

export async function updateJob(id: number, fd: FormData) {
  await requirePermission("hiring");
  const r = parseJob(fd);
  if (!r.success) go(`/hiring/jobs/${id}/edit`, "error", r.error.issues[0].message);
  const [old] = await db.select().from(jobOpenings).where(eq(jobOpenings.id, id));
  await db.update(jobOpenings).set({
    ...r.data,
    closedAt: r.data.status === "closed" ? (old?.closedAt ?? new Date()) : null,
  }).where(eq(jobOpenings.id, id));
  if (old) await audit("update", "hiring_job", id, `Edited job ${r.data.title}`, changes(old, r.data));
  revalidatePath("/hiring");
  go(`/hiring/jobs/${id}`, "ok", "Job saved.");
}

export async function setJobStatus(id: number, status: "open" | "on_hold" | "closed") {
  await requirePermission("hiring");
  const [job] = await db.update(jobOpenings).set({ status, closedAt: status === "closed" ? new Date() : null }).where(eq(jobOpenings.id, id)).returning({ title: jobOpenings.title });
  await audit("update", "hiring_job", id, `${job?.title ?? "Job"}: ${status === "closed" ? "closed" : status === "open" ? "reopened" : "put on hold"}`);
  revalidatePath("/hiring");
  go(`/hiring/jobs/${id}`, "ok", status === "closed" ? "Job closed." : status === "open" ? "Job reopened." : "Job put on hold.");
}

/* ───────── Pipeline ───────── */

/** Used by the drag-and-drop board. Returns instead of redirecting. */
export async function moveCard(appId: number, stageId: number, reason?: string) {
  const s = await requirePermission("hiring");
  await moveApplication(appId, stageId, s.email, reason ?? null);
  revalidatePath("/hiring", "layout");
}

export async function moveFromForm(fd: FormData) {
  const s = await requirePermission("hiring");
  const appId = Number(fd.get("appId"));
  const stageId = Number(fd.get("stageId"));
  const back = str(fd, "back") || "/hiring";
  await moveApplication(appId, stageId, s.email, optStr(fd, "reason"));
  revalidatePath("/hiring", "layout");
  go(back, "ok", "Stage updated.");
}

export async function addCandidateToJob(candidateId: number, fd: FormData) {
  const s = await requirePermission("hiring");
  const jobId = Number(fd.get("jobId"));
  if (!jobId) go(`/hiring/candidates/${candidateId}`, "error", "Pick a job.");
  const [c] = await db.select({ source: candidates.source }).from(candidates).where(eq(candidates.id, candidateId));
  const id = await addToJob(candidateId, jobId, c?.source ?? null, s.email);
  revalidatePath("/hiring", "layout");
  go(`/hiring/candidates/${candidateId}`, id ? "ok" : "error", id ? "Added to the job." : "Already in that job's pipeline.");
}

/* ───────── Candidates ───────── */

const CandidateSchema = z.object({
  name: z.string().min(2, "Enter the candidate's name."),
  email: z.string().email("That email doesn't look right.").nullable(),
  phone: z.string().nullable(),
  location: z.string().nullable(),
  currentCompany: z.string().nullable(),
  currentTitle: z.string().nullable(),
  experienceYears: z.number().min(0).max(60).nullable(),
  currentCtc: z.number().int().min(0).nullable(),
  expectedCtc: z.number().int().min(0).nullable(),
  noticeDays: z.number().int().min(0).max(365).nullable(),
  skills: z.array(z.string()),
  tags: z.array(z.string()),
  source: z.string().nullable(),
  sourceDetail: z.string().nullable(),
  linkedinUrl: z.string().nullable(),
});

function parseCandidate(fd: FormData) {
  return CandidateSchema.safeParse({
    name: str(fd, "name"),
    email: optStr(fd, "email")?.toLowerCase() ?? null,
    phone: optStr(fd, "phone"),
    location: optStr(fd, "location"),
    currentCompany: optStr(fd, "currentCompany"),
    currentTitle: optStr(fd, "currentTitle"),
    experienceYears: optNum(fd, "experienceYears"),
    currentCtc: optInt(fd, "currentCtc"),
    expectedCtc: optInt(fd, "expectedCtc"),
    noticeDays: optInt(fd, "noticeDays"),
    skills: splitList(str(fd, "skills")),
    tags: splitList(str(fd, "tags")),
    source: optStr(fd, "source"),
    sourceDetail: optStr(fd, "sourceDetail"),
    linkedinUrl: optStr(fd, "linkedinUrl"),
  });
}

export async function createCandidate(fd: FormData) {
  const s = await requirePermission("hiring");
  const r = parseCandidate(fd);
  if (!r.success) go("/hiring/candidates/new", "error", r.error.issues[0].message);
  const d = r.data;
  const dup = await findDuplicates(d.email, d.phone);
  if (dup.length && fd.get("allowDuplicate") !== "on") {
    go(`/hiring/candidates/${dup[0].id}`, "error", `${dup[0].name} already has this email or phone, so no new profile was made. Here is the existing one.`);
  }
  const [row] = await db.insert(candidates).values({ ...d, emailKey: emailKey(d.email), phoneKey: phoneKey(d.phone) })
    .returning({ id: candidates.id });
  await logEvent({ candidateId: row.id, type: "created", text: "Added by hand", userEmail: s.email });
  const file = fd.get("cv");
  if (file instanceof File && file.size > 0) {
    await saveCvFile(row.id, file, s.email);
  }
  const jobId = Number(fd.get("jobId"));
  if (jobId) await addToJob(row.id, jobId, d.source, s.email);
  revalidatePath("/hiring", "layout");
  go(`/hiring/candidates/${row.id}`, "ok", "Candidate added.");
}

async function saveCvFile(candidateId: number, file: File, userEmail: string) {
  const { createHash } = await import("node:crypto");
  const { extractCvText } = await import("@/lib/hiring/extract-text");
  const buf = Buffer.from(await file.arrayBuffer());
  if (buf.length > 4 * 1024 * 1024) return;
  const text = (await extractCvText(buf, file.name)).replace(/\u0000/g, "").slice(0, 200_000);
  await db.insert(schema.candidateFiles).values({
    candidateId, fileName: file.name, mimeType: file.type || "application/octet-stream", size: buf.length,
    sha256: createHash("sha256").update(buf).digest("hex"), data: buf,
  });
  if (text) await db.update(candidates).set({ resumeText: text }).where(eq(candidates.id, candidateId));
  await logEvent({ candidateId, type: "note", text: `CV uploaded: ${file.name}`, userEmail });
}

export async function uploadCandidateCv(candidateId: number, fd: FormData) {
  const s = await requirePermission("hiring");
  const file = fd.get("cv");
  if (!(file instanceof File) || file.size === 0) go(`/hiring/candidates/${candidateId}`, "error", "Choose a CV file.");
  if (file.size > 4 * 1024 * 1024) go(`/hiring/candidates/${candidateId}`, "error", "That file is bigger than 4 MB.");
  await saveCvFile(candidateId, file, s.email);
  revalidatePath(`/hiring/candidates/${candidateId}`);
  go(`/hiring/candidates/${candidateId}`, "ok", "CV added.");
}

export async function updateCandidate(id: number, fd: FormData) {
  await requirePermission("hiring");
  const r = parseCandidate(fd);
  const path = `/hiring/candidates/${id}`;
  if (!r.success) go(path, "error", r.error.issues[0].message);
  const d = r.data;
  await db.update(candidates).set({ ...d, emailKey: emailKey(d.email), phoneKey: phoneKey(d.phone), updatedAt: new Date() })
    .where(eq(candidates.id, id));
  revalidatePath("/hiring", "layout");
  go(path, "ok", "Details saved.");
}

export async function rateCandidate(id: number, rating: number) {
  await requirePermission("hiring");
  await db.update(candidates).set({ rating: rating >= 1 && rating <= 5 ? rating : null }).where(eq(candidates.id, id));
  revalidatePath(`/hiring/candidates/${id}`);
}

export async function addNote(candidateId: number, fd: FormData) {
  const s = await requirePermission("hiring");
  const text = str(fd, "note");
  if (!text) go(`/hiring/candidates/${candidateId}`, "error", "Write a note first.");
  await logEvent({ candidateId, type: "note", text, userEmail: s.email });
  revalidatePath(`/hiring/candidates/${candidateId}`);
  go(`/hiring/candidates/${candidateId}#timeline`, "ok", "Note added.");
}

export async function mergeInto(keepId: number, fd: FormData) {
  const s = await requirePermission("hiring");
  const dupId = Number(fd.get("dupId"));
  await mergeCandidates(keepId, dupId, s.email);
  revalidatePath("/hiring", "layout");
  go(`/hiring/candidates/${keepId}`, "ok", "Duplicate profile merged into this one.");
}

export async function deleteCandidate(id: number) {
  await requirePermission("hiring");
  const [gone] = await db.delete(candidates).where(eq(candidates.id, id)).returning({ name: candidates.name });
  if (gone) await audit("delete", "hiring", id, `Deleted candidate ${gone.name} with their CVs, interviews and history`);
  revalidatePath("/hiring", "layout");
  go("/hiring/candidates", "ok", "Candidate deleted.");
}

/* ───────── Bulk CV upload (one file per call, driven by the browser) ───────── */

export async function uploadOneCv(fd: FormData): Promise<IngestResult> {
  const s = await requirePermission("hiring");
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { fileName: "?", outcome: "error", message: "Empty file" };
  if (!/\.(pdf|docx?|txt|rtf)$/i.test(file.name)) return { fileName: file.name, outcome: "error", message: "Only PDF, Word or text files" };
  try {
    const res = await ingestCv({
      buf: Buffer.from(await file.arrayBuffer()), fileName: file.name, mimeType: file.type,
      source: optStr(fd, "source"), jobId: Number(fd.get("jobId")) || null, userEmail: s.email,
    });
    revalidatePath("/hiring", "layout");
    return res;
  } catch (e) {
    console.error("CV upload failed", file.name, e);
    return { fileName: file.name, outcome: "error", message: "Could not save this file" };
  }
}

/* ───────── Interviews ───────── */

export async function scheduleInterview(candidateId: number, fd: FormData) {
  const s = await requirePermission("hiring");
  const path = `/hiring/candidates/${candidateId}`;
  const appId = Number(fd.get("appId"));
  const date = str(fd, "date");
  const time = str(fd, "time");
  if (!appId) go(path, "error", "Pick the job this interview is for.");
  if (!date || !time) go(path, "error", "Pick the interview date and time.");
  // Times are entered in India time.
  const scheduledAt = new Date(`${date}T${time}:00+05:30`);
  if (Number.isNaN(scheduledAt.getTime())) go(path, "error", "That date or time doesn't look right.");
  const allowedPanel = new Set((await panelOptions()).map((p) => p.id));
  const panelUserIds = [...new Set(fd.getAll("panel").map(Number))].filter((n) => allowedPanel.has(n));
  const [iv] = await db.insert(interviews).values({
    applicationId: appId,
    round: str(fd, "round") || "Interview",
    scheduledAt,
    durationMin: optInt(fd, "durationMin") ?? 30,
    mode: (str(fd, "mode") || "in_person") as "in_person" | "phone" | "video",
    location: optStr(fd, "location"),
    interviewers: optStr(fd, "interviewers"),
    panelUserIds,
  }).returning({ id: interviews.id });
  await logEvent({ candidateId, applicationId: appId, type: "interview", text: `${str(fd, "round") || "Interview"} scheduled for ${date} ${time}`, userEmail: s.email });
  // Move to the interview column if the candidate is still earlier in the pipeline.
  const stages = await db.select().from(hiringStages).orderBy(asc(hiringStages.position));
  const ivStage = stages.find((x) => x.kind === "active" && /interview/i.test(x.name));
  const [app] = await db.select().from(applications).where(eq(applications.id, appId));
  const cur = stages.find((x) => x.id === app?.stageId);
  if (ivStage && cur && cur.kind === "active" && cur.position < ivStage.position) {
    await moveApplication(appId, ivStage.id, s.email);
  }
  revalidatePath("/hiring", "layout");
  go(`${path}?email=interview&interview=${iv.id}`, "ok", "Interview scheduled. Send the invitation below.");
}

/**
 * Records one person's feedback on an interview. Each panel member (and HR) has their own
 * entry, so several interviewers never overwrite each other. Also sets the interview outcome.
 */
export async function saveFeedback(interviewId: number, candidateId: number, fd: FormData) {
  const s = await requireSession();
  const fromMy = fd.get("from") === "my";
  const back = fromMy ? "/interviews?show=past" : `/hiring/candidates/${candidateId}`;
  const mayEdit = allowed(s, "hiring") || (allowed(s, "interviews") && (await isOnPanel(s.userId, interviewId)));
  if (!mayEdit) go(back, "error", "You are not on this interview's panel.");
  const [row] = await db.select({ iv: interviews, candidateId: applications.candidateId, scorecard: jobOpenings.scorecard })
    .from(interviews)
    .innerJoin(applications, eq(interviews.applicationId, applications.id))
    .innerJoin(jobOpenings, eq(applications.jobId, jobOpenings.id))
    .where(eq(interviews.id, interviewId));
  if (!row) go(back, "error", "That interview no longer exists.");
  const status = (str(fd, "status") || "completed") as "scheduled" | "completed" | "cancelled" | "no_show";
  if (!["scheduled", "completed", "cancelled", "no_show"].includes(status)) go(back, "error", "Pick how the interview went.");
  const r = optInt(fd, "rating");
  const rating = r && r >= 1 && r <= 5 ? r : null;
  const rec = optStr(fd, "recommendation");
  const recommendation = rec && ["strong_yes", "yes", "no", "strong_no"].includes(rec) ? rec : null;
  const comments = optStr(fd, "feedback");
  const raw: Record<string, unknown> = {};
  row.scorecard.forEach((c, i) => { raw[c] = fd.get(`score_${i}`); });
  const scores = cleanScores(row.scorecard, raw);
  const hasFeedback = rating !== null || recommendation !== null || !!comments || Object.keys(scores).length > 0;

  await db.update(interviews).set({ status }).where(eq(interviews.id, interviewId));
  if (hasFeedback) {
    const now = new Date();
    await db.insert(interviewFeedback).values({
      interviewId, userId: s.userId, authorName: s.name || s.email, rating, recommendation, comments, scores,
    }).onConflictDoUpdate({
      target: [interviewFeedback.interviewId, interviewFeedback.userId],
      set: { authorName: s.name || s.email, rating, recommendation, comments, scores, updatedAt: now },
    });
  }
  // Trust the interview's own candidate, not the id the form was bound with.
  await logEvent({
    candidateId: row.candidateId, applicationId: row.iv.applicationId, type: "interview",
    text: `${row.iv.round}: ${status.replace("_", " ")}${hasFeedback ? `. Feedback from ${s.name || s.email}` : ""}${rating ? `, rated ${rating}/5` : ""}${recommendation ? `, ${recommendation.replace("_", " ")}` : ""}`,
    userEmail: s.email,
  });
  revalidatePath("/hiring", "layout");
  revalidatePath("/interviews");
  go(back, "ok", hasFeedback ? "Feedback saved. Thank you!" : "Interview updated.");
}

/* ───────── Offers ───────── */

export async function createOffer(candidateId: number, fd: FormData) {
  const s = await requirePermission("hiring");
  const path = `/hiring/candidates/${candidateId}`;
  const appId = Number(fd.get("appId"));
  const designation = str(fd, "designation");
  const ctc = optInt(fd, "ctcAnnual");
  if (!appId) go(path, "error", "Pick the job this offer is for.");
  if (!designation || !ctc) go(path, "error", "Enter the designation and annual CTC.");
  await db.insert(offers).values({
    applicationId: appId, designation, ctcAnnual: ctc, joiningDate: optStr(fd, "joiningDate"),
    expiresOn: optStr(fd, "expiresOn"), notes: optStr(fd, "notes"),
  });
  await logEvent({ candidateId, applicationId: appId, type: "offer", text: `Offer created: ${designation}, ₹${ctc.toLocaleString("en-IN")} a year`, userEmail: s.email });
  const stages = await db.select().from(hiringStages).orderBy(asc(hiringStages.position));
  const offerStage = stages.find((x) => x.kind === "active" && /offer/i.test(x.name));
  const [app] = await db.select().from(applications).where(eq(applications.id, appId));
  const cur = stages.find((x) => x.id === app?.stageId);
  if (offerStage && cur && cur.kind === "active" && cur.position < offerStage.position) {
    await moveApplication(appId, offerStage.id, s.email);
  }
  revalidatePath("/hiring", "layout");
  go(path, "ok", "Offer created. Download the letter or email it from the Offer card.");
}

export async function setOfferStatus(offerId: number, candidateId: number, status: "sent" | "accepted" | "declined" | "withdrawn") {
  const s = await requirePermission("hiring");
  const now = new Date();
  await db.update(offers).set({
    status,
    ...(status === "sent" ? { sentAt: now } : { respondedAt: now }),
  }).where(eq(offers.id, offerId));
  const [o] = await db.select().from(offers).where(eq(offers.id, offerId));
  await logEvent({ candidateId, applicationId: o?.applicationId, type: "offer", text: `Offer marked ${status}`, userEmail: s.email });
  if (o && status === "accepted") {
    const [hired] = await db.select().from(hiringStages).where(eq(hiringStages.kind, "hired")).limit(1);
    if (hired) await moveApplication(o.applicationId, hired.id, s.email);
  }
  revalidatePath("/hiring", "layout");
  go(`/hiring/candidates/${candidateId}`, "ok", status === "accepted" ? "Offer accepted and candidate marked hired. You can now add them as an employee." : `Offer marked ${status}.`);
}

/* ───────── Convert to employee ───────── */

export async function convertToEmployee(candidateId: number, fd: FormData) {
  const s = await requirePermission("hiring");
  const path = `/hiring/candidates/${candidateId}/hire`;
  const empCode = str(fd, "empCode").toUpperCase();
  if (!empCode) go(path, "error", "Enter an employee code.");
  const [c] = await db.select().from(candidates).where(eq(candidates.id, candidateId));
  if (!c) go("/hiring/candidates", "error", "Candidate not found.");
  if (c.employeeId) go(`/employees/${c.employeeId}`, "ok", "Already added as an employee.");
  let empId: number;
  try {
    const [e] = await db.insert(schema.employees).values({
      empCode,
      name: str(fd, "name") || c.name,
      email: optStr(fd, "email"),
      phone: optStr(fd, "phone"),
      category: (str(fd, "category") || "office_staff") as "office_staff" | "field_helper",
      payrollStatus: (str(fd, "payrollStatus") || "on_payroll") as "on_payroll" | "off_payroll",
      designation: optStr(fd, "designation"),
      department: optStr(fd, "department"),
      dateOfJoining: optStr(fd, "dateOfJoining"),
    }).returning({ id: schema.employees.id });
    empId = e.id;
  } catch (e) {
    const err = e as { code?: string; cause?: { code?: string } };
    if (err?.code === "23505" || err?.cause?.code === "23505") go(path, "error", "That employee code is already used.");
    throw e;
  }
  await db.update(candidates).set({ employeeId: empId }).where(eq(candidates.id, candidateId));
  await logEvent({ candidateId, type: "note", text: `Added as employee ${empCode}`, userEmail: s.email });
  revalidatePath("/employees");
  revalidatePath("/hiring", "layout");
  go(`/employees/${empId}`, "ok", "Employee created from the candidate. Add salary and bank details to put them on payroll.");
}

/* ───────── Emails ───────── */

export async function logEmail(candidateId: number, subject: string) {
  const s = await requirePermission("hiring");
  await logEvent({ candidateId, type: "email", text: `Email: ${subject}`, userEmail: s.email });
  revalidatePath(`/hiring/candidates/${candidateId}`);
}

/* ───────── Setup: stages, sources, templates ───────── */

export async function saveStage(fd: FormData) {
  await requirePermission("hiring");
  const id = Number(fd.get("id")) || null;
  const name = str(fd, "name");
  if (!name) go("/hiring/setup", "error", "Enter a stage name.");
  if (id) {
    await db.update(hiringStages).set({ name }).where(eq(hiringStages.id, id));
  } else {
    // New stages go just before Hired.
    const stages = await db.select().from(hiringStages).orderBy(asc(hiringStages.position));
    const hired = stages.find((x) => x.kind !== "active");
    const pos = hired ? hired.position : (stages.at(-1)?.position ?? 0) + 1;
    await db.transaction(async (tx) => {
      for (const st of stages.filter((x) => x.position >= pos)) {
        await tx.update(hiringStages).set({ position: st.position + 1 }).where(eq(hiringStages.id, st.id));
      }
      await tx.insert(hiringStages).values({ name, position: pos, kind: "active" });
    });
  }
  await audit(id ? "update" : "create", "hiring_setup", id, `Pipeline stage ${id ? "renamed to" : "added:"} ${name}`);
  revalidatePath("/hiring", "layout");
  go("/hiring/setup", "ok", "Stage saved.");
}

export async function moveStage(id: number, dir: -1 | 1) {
  await requirePermission("hiring");
  const stages = await db.select().from(hiringStages).where(eq(hiringStages.kind, "active")).orderBy(asc(hiringStages.position));
  const i = stages.findIndex((x) => x.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= stages.length) return;
  await db.transaction(async (tx) => {
    await tx.update(hiringStages).set({ position: stages[j].position }).where(eq(hiringStages.id, stages[i].id));
    await tx.update(hiringStages).set({ position: stages[i].position }).where(eq(hiringStages.id, stages[j].id));
  });
  revalidatePath("/hiring", "layout");
}

export async function deleteStage(id: number) {
  await requirePermission("hiring");
  const [st] = await db.select().from(hiringStages).where(eq(hiringStages.id, id));
  if (!st || st.kind !== "active") go("/hiring/setup", "error", "Hired and Rejected can't be removed.");
  const [used] = await db.select({ id: applications.id }).from(applications).where(eq(applications.stageId, id)).limit(1);
  if (used) go("/hiring/setup", "error", `Move everyone out of "${st.name}" before removing it.`);
  const actives = await db.select().from(hiringStages).where(eq(hiringStages.kind, "active"));
  if (actives.length <= 1) go("/hiring/setup", "error", "Keep at least one stage.");
  await db.delete(hiringStages).where(eq(hiringStages.id, id));
  await audit("delete", "hiring_setup", id, `Pipeline stage removed: ${st.name}`);
  revalidatePath("/hiring", "layout");
  go("/hiring/setup", "ok", "Stage removed.");
}

export async function addSource(fd: FormData) {
  await requirePermission("hiring");
  const name = str(fd, "name");
  if (!name) go("/hiring/setup", "error", "Enter a source name.");
  await db.insert(candidateSources).values({ name }).onConflictDoUpdate({ target: candidateSources.name, set: { active: true } });
  await audit("create", "hiring_setup", null, `Candidate source added: ${name}`);
  revalidatePath("/hiring", "layout");
  go("/hiring/setup", "ok", "Source added.");
}

export async function hideSource(id: number) {
  await requirePermission("hiring");
  const [src] = await db.update(candidateSources).set({ active: false }).where(eq(candidateSources.id, id)).returning({ name: candidateSources.name });
  await audit("update", "hiring_setup", id, `Candidate source hidden: ${src?.name ?? id}`);
  revalidatePath("/hiring", "layout");
  go("/hiring/setup", "ok", "Source hidden. Candidates already tagged keep it.");
}

export async function saveTemplate(fd: FormData) {
  await requirePermission("hiring");
  const id = Number(fd.get("id")) || null;
  const v = { name: str(fd, "name"), subject: str(fd, "subject"), body: String(fd.get("body") ?? ""), updatedAt: new Date() };
  if (!v.name || !v.subject || !v.body.trim()) go("/hiring/setup#templates", "error", "Fill in the name, subject and message.");
  if (id) await db.update(emailTemplates).set(v).where(eq(emailTemplates.id, id));
  else await db.insert(emailTemplates).values(v);
  await audit(id ? "update" : "create", "hiring_setup", id, `Email template saved: ${v.name}`);
  revalidatePath("/hiring", "layout");
  go("/hiring/setup#templates", "ok", "Template saved.");
}

export async function deleteTemplate(id: number) {
  await requirePermission("hiring");
  const [tpl] = await db.delete(emailTemplates).where(eq(emailTemplates.id, id)).returning({ name: emailTemplates.name });
  await audit("delete", "hiring_setup", id, `Email template deleted: ${tpl?.name ?? id}`);
  revalidatePath("/hiring", "layout");
  go("/hiring/setup#templates", "ok", "Template deleted.");
}

/* ───────── Misc ───────── */

export async function withdrawApplication(appId: number, candidateId: number) {
  const s = await requirePermission("hiring");
  await db.update(applications).set({ status: "withdrawn", closedAt: new Date() })
    .where(and(eq(applications.id, appId), eq(applications.candidateId, candidateId)));
  await logEvent({ candidateId, applicationId: appId, type: "stage", text: "Candidate withdrew", userEmail: s.email });
  revalidatePath("/hiring", "layout");
  go(`/hiring/candidates/${candidateId}`, "ok", "Marked as withdrawn.");
}

export async function addManyToJob(jobId: number, fd: FormData) {
  const s = await requirePermission("hiring");
  const ids = fd.getAll("candidateId").map(Number).filter(Boolean);
  if (!ids.length) go(`/hiring/candidates?job=${jobId}&add=1`, "error", "Tick at least one candidate.");
  let added = 0;
  for (const cid of ids) {
    const [c] = await db.select({ source: candidates.source }).from(candidates).where(eq(candidates.id, cid));
    if (await addToJob(cid, jobId, c?.source ?? null, s.email)) added++;
  }
  revalidatePath("/hiring", "layout");
  go(`/hiring/jobs/${jobId}`, "ok", `${added} candidate${added === 1 ? "" : "s"} added to this job${ids.length - added ? `, ${ids.length - added} were already in it` : ""}.`);
}
