import "server-only";
import { createHash } from "node:crypto";
import { and, asc, eq, inArray, ne, notInArray, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { emailKey, phoneKey } from "./keys";
import { extractCvText } from "./extract-text";
import { parseCvText } from "./parse-cv";

const { candidates, candidateFiles, applications, candidateEvents, hiringStages } = schema;

export const MAX_CV_BYTES = 4 * 1024 * 1024;

export async function getStages() {
  return db.select().from(hiringStages).orderBy(asc(hiringStages.position));
}

export async function getSources() {
  return db.select().from(schema.candidateSources).where(eq(schema.candidateSources.active, true))
    .orderBy(asc(schema.candidateSources.id));
}

export async function firstStageId() {
  const [s] = await db.select({ id: hiringStages.id }).from(hiringStages)
    .where(eq(hiringStages.kind, "active")).orderBy(asc(hiringStages.position)).limit(1);
  if (!s) throw new Error("No pipeline stages set up.");
  return s.id;
}

/** Other candidates with the same email or phone. */
export async function findDuplicates(email: string | null, phone: string | null, excludeId?: number) {
  const ek = emailKey(email);
  const pk = phoneKey(phone);
  const conds = [ek ? eq(candidates.emailKey, ek) : undefined, pk ? eq(candidates.phoneKey, pk) : undefined]
    .filter(Boolean);
  if (!conds.length) return [];
  return db.select().from(candidates)
    .where(and(or(...conds), excludeId ? ne(candidates.id, excludeId) : undefined))
    .orderBy(asc(candidates.id));
}

/** Adds to the candidate's own history and to the activity log in Settings. */
export async function logEvent(e: typeof candidateEvents.$inferInsert) {
  await db.insert(candidateEvents).values(e);
  await auditEvent(e);
}

/** Mirrors a candidate event into the shared activity log. Never throws (see audit()). */
async function auditEvent(e: typeof candidateEvents.$inferInsert) {
  try {
    const [c] = await db.select({ name: candidates.name }).from(candidates).where(eq(candidates.id, e.candidateId));
    let what = e.text ?? e.type;
    if (e.type === "stage" && e.toStageId) {
      const ids = [e.fromStageId, e.toStageId].filter((x): x is number => typeof x === "number");
      const names = new Map((await db.select().from(hiringStages).where(inArray(hiringStages.id, ids))).map((x) => [x.id, x.name]));
      what = `Moved${e.fromStageId ? ` from ${names.get(e.fromStageId) ?? "?"}` : ""} to ${names.get(e.toStageId) ?? "?"}${e.text ? ` (${e.text})` : ""}`;
    }
    await audit(e.type, "hiring", e.candidateId, `${c?.name ?? `Candidate #${e.candidateId}`}: ${what}`.slice(0, 500));
  } catch (err) {
    console.error("hiring audit failed", err);
  }
}

/** Puts a candidate on a job's pipeline (first stage). Does nothing if already there. */
export async function addToJob(candidateId: number, jobId: number, source: string | null, userEmail: string) {
  const stageId = await firstStageId();
  const [app] = await db.insert(applications).values({ candidateId, jobId, stageId, source })
    .onConflictDoNothing().returning({ id: applications.id });
  if (app) await logEvent({ candidateId, applicationId: app.id, type: "stage", toStageId: stageId, text: "Added to job", userEmail });
  return app?.id ?? null;
}

export async function moveApplication(appId: number, stageId: number, userEmail: string, reason?: string | null) {
  const [app] = await db.select().from(applications).where(eq(applications.id, appId));
  const [stage] = await db.select().from(hiringStages).where(eq(hiringStages.id, stageId));
  if (!app || !stage || app.stageId === stageId) return;
  const status = stage.kind === "active" ? "active" : stage.kind;
  await db.update(applications).set({
    stageId,
    status,
    stageChangedAt: new Date(),
    closedAt: status === "active" ? null : new Date(),
    rejectReason: status === "rejected" ? (reason || app.rejectReason) : null,
  }).where(eq(applications.id, appId));
  await logEvent({
    candidateId: app.candidateId, applicationId: appId, type: "stage", fromStageId: app.stageId, toStageId: stageId,
    text: reason || null, userEmail,
  });
}

export type IngestResult = {
  fileName: string;
  candidateId?: number;
  name?: string;
  outcome: "added" | "updated" | "same_file" | "error";
  message?: string;
};

/**
 * Saves one CV: reads it, finds an existing candidate with the same email or
 * phone (or the exact same file), otherwise creates a new candidate. Then adds
 * them to the chosen job.
 */
export async function ingestCv(opts: {
  buf: Buffer; fileName: string; mimeType: string; source: string | null; jobId: number | null; userEmail: string;
}): Promise<IngestResult> {
  const { buf, fileName, mimeType, source, jobId, userEmail } = opts;
  if (buf.length > MAX_CV_BYTES) return { fileName, outcome: "error", message: "File is bigger than 4 MB" };
  const sha = createHash("sha256").update(buf).digest("hex");

  const [sameFile] = await db.select({ candidateId: candidateFiles.candidateId }).from(candidateFiles)
    .where(eq(candidateFiles.sha256, sha)).limit(1);
  if (sameFile) {
    const [c] = await db.select({ name: candidates.name }).from(candidates).where(eq(candidates.id, sameFile.candidateId));
    if (jobId) await addToJob(sameFile.candidateId, jobId, source, userEmail);
    return { fileName, candidateId: sameFile.candidateId, name: c?.name, outcome: "same_file", message: "This exact CV is already saved" };
  }

  const text = (await extractCvText(buf, fileName)).replace(/\u0000/g, "").slice(0, 200_000);
  const p = parseCvText(text, fileName);
  const [existing] = await findDuplicates(p.email, p.phone);

  let candidateId: number;
  let name: string;
  let outcome: IngestResult["outcome"];
  if (existing) {
    candidateId = existing.id;
    name = existing.name;
    outcome = "updated";
    await db.update(candidates).set({
      email: existing.email ?? p.email,
      emailKey: existing.emailKey ?? emailKey(p.email),
      phone: existing.phone ?? p.phone,
      phoneKey: existing.phoneKey ?? phoneKey(p.phone),
      experienceYears: p.experienceYears ?? existing.experienceYears,
      skills: Array.from(new Set([...existing.skills, ...p.skills])),
      linkedinUrl: existing.linkedinUrl ?? p.linkedinUrl,
      resumeText: text || existing.resumeText,
      updatedAt: new Date(),
    }).where(eq(candidates.id, existing.id));
    await logEvent({ candidateId, type: "note", text: `New CV received${source ? ` from ${source}` : ""}: ${fileName}`, userEmail });
  } else {
    name = p.name ?? "Unnamed candidate";
    outcome = "added";
    const [row] = await db.insert(candidates).values({
      name, email: p.email, phone: p.phone, emailKey: emailKey(p.email), phoneKey: phoneKey(p.phone),
      experienceYears: p.experienceYears, skills: p.skills, linkedinUrl: p.linkedinUrl,
      source, resumeText: text || null,
    }).returning({ id: candidates.id });
    candidateId = row.id;
    await logEvent({ candidateId, type: "created", text: `Added from CV${source ? ` (${source})` : ""}: ${fileName}`, userEmail });
  }
  await db.insert(candidateFiles).values({ candidateId, fileName, mimeType: mimeType || "application/octet-stream", size: buf.length, sha256: sha, data: buf });
  if (jobId) await addToJob(candidateId, jobId, source, userEmail);
  const message = !text ? "Could not read text from this file. Please check the details." :
    outcome === "added" && (!p.email && !p.phone) ? "No email or phone found. Please check the details." : undefined;
  return { fileName, candidateId, name, outcome, message };
}

/** Folds candidate `dupId` into `keepId`: files, jobs, history and blank details move across. */
export async function mergeCandidates(keepId: number, dupId: number, userEmail: string) {
  if (keepId === dupId) return;
  await db.transaction(async (tx) => {
    const [keep] = await tx.select().from(candidates).where(eq(candidates.id, keepId));
    const [dup] = await tx.select().from(candidates).where(eq(candidates.id, dupId));
    if (!keep || !dup) return;
    const keepJobs = (await tx.select({ jobId: applications.jobId }).from(applications)
      .where(eq(applications.candidateId, keepId))).map((r) => r.jobId);
    await tx.update(applications).set({ candidateId: keepId })
      .where(and(eq(applications.candidateId, dupId), keepJobs.length ? notInArray(applications.jobId, keepJobs) : undefined));
    await tx.update(candidateFiles).set({ candidateId: keepId }).where(eq(candidateFiles.candidateId, dupId));
    await tx.update(schema.candidateDocuments).set({ candidateId: keepId }).where(eq(schema.candidateDocuments.candidateId, dupId));
    await tx.update(schema.hiringTasks).set({ candidateId: keepId }).where(eq(schema.hiringTasks.candidateId, dupId));
    // Events of applications that move keep their link; the rest lose it before the duplicate's applications are deleted.
    const movedApps = (await tx.select({ id: applications.id }).from(applications).where(eq(applications.candidateId, keepId))).map((r) => r.id);
    await tx.update(candidateEvents).set({
      candidateId: keepId,
      applicationId: movedApps.length
        ? sql`case when ${inArray(candidateEvents.applicationId, movedApps)} then ${candidateEvents.applicationId} else null end`
        : null,
    }).where(eq(candidateEvents.candidateId, dupId));
    const pick = <T,>(a: T | null, b: T | null) => (a ?? b);
    await tx.update(candidates).set({
      email: pick(keep.email, dup.email), emailKey: pick(keep.emailKey, dup.emailKey),
      phone: pick(keep.phone, dup.phone), phoneKey: pick(keep.phoneKey, dup.phoneKey),
      location: pick(keep.location, dup.location), currentCompany: pick(keep.currentCompany, dup.currentCompany),
      currentTitle: pick(keep.currentTitle, dup.currentTitle), experienceYears: pick(keep.experienceYears, dup.experienceYears),
      currentCtc: pick(keep.currentCtc, dup.currentCtc), expectedCtc: pick(keep.expectedCtc, dup.expectedCtc),
      noticeDays: pick(keep.noticeDays, dup.noticeDays), source: pick(keep.source, dup.source),
      rating: pick(keep.rating, dup.rating), linkedinUrl: pick(keep.linkedinUrl, dup.linkedinUrl),
      resumeText: pick(keep.resumeText, dup.resumeText), employeeId: pick(keep.employeeId, dup.employeeId),
      skills: Array.from(new Set([...keep.skills, ...dup.skills])),
      tags: Array.from(new Set([...keep.tags, ...dup.tags])),
      updatedAt: new Date(),
    }).where(eq(candidates.id, keepId));
    await tx.delete(candidates).where(eq(candidates.id, dupId));
    await tx.insert(candidateEvents).values({ candidateId: keepId, type: "merged", text: `Merged duplicate profile "${dup.name}" into this one`, userEmail });
  });
}

export async function candidateIdsForApps(appIds: number[]) {
  if (!appIds.length) return [];
  return db.select({ id: applications.id, candidateId: applications.candidateId }).from(applications)
    .where(inArray(applications.id, appIds));
}

/** Suggests the next free employee code like EH0012, following the codes already used. */
export async function suggestEmpCode(): Promise<string> {
  const rows = await db.select({ c: schema.employees.empCode }).from(schema.employees);
  const used = new Set(rows.map((r) => r.c.toUpperCase()));
  const nums = rows.map((r) => r.c.match(/^([A-Z]+)(\d+)$/i)).filter(Boolean) as RegExpMatchArray[];
  const prefix = nums.length ? nums.sort((a, b) => Number(b[2]) - Number(a[2]))[0][1].toUpperCase() : "EH";
  const width = nums.length ? nums[0][2].length : 4;
  let n = nums.length ? Number(nums[0][2]) + 1 : 1;
  while (used.has(`${prefix}${String(n).padStart(width, "0")}`)) n++;
  return `${prefix}${String(n).padStart(width, "0")}`;
}

/** A public application from the careers page. Form details win over what the CV says. */
export async function applyPublic(opts: {
  jobId: number; name: string; email: string | null; phone: string | null; location: string | null;
  experienceYears: number | null; file: { buf: Buffer; fileName: string; mimeType: string } | null;
}) {
  const source = "Careers page";
  const userEmail = "careers page";
  const [dup] = await findDuplicates(opts.email, opts.phone);
  let candidateId: number;
  let text = "";
  if (opts.file) text = (await extractCvText(opts.file.buf, opts.file.fileName)).replace(/\u0000/g, "").slice(0, 200_000);
  const parsed = parseCvText(text, opts.file?.fileName ?? "");
  if (dup) {
    candidateId = dup.id;
    await db.update(candidates).set({
      email: dup.email ?? opts.email, emailKey: dup.emailKey ?? emailKey(opts.email),
      phone: dup.phone ?? opts.phone, phoneKey: dup.phoneKey ?? phoneKey(opts.phone),
      location: opts.location ?? dup.location, experienceYears: opts.experienceYears ?? dup.experienceYears,
      skills: Array.from(new Set([...dup.skills, ...parsed.skills])), resumeText: text || dup.resumeText, updatedAt: new Date(),
    }).where(eq(candidates.id, dup.id));
    await logEvent({ candidateId, type: "note", text: "Applied again through the careers page", userEmail });
  } else {
    const [row] = await db.insert(candidates).values({
      name: opts.name, email: opts.email, phone: opts.phone, emailKey: emailKey(opts.email), phoneKey: phoneKey(opts.phone),
      location: opts.location, experienceYears: opts.experienceYears ?? parsed.experienceYears, skills: parsed.skills,
      linkedinUrl: parsed.linkedinUrl, source, resumeText: text || null,
    }).returning({ id: candidates.id });
    candidateId = row.id;
    await logEvent({ candidateId, type: "created", text: "Applied through the careers page", userEmail });
  }
  if (opts.file) {
    const sha = createHash("sha256").update(opts.file.buf).digest("hex");
    await db.insert(candidateFiles).values({
      candidateId, fileName: opts.file.fileName, mimeType: opts.file.mimeType || "application/octet-stream",
      size: opts.file.buf.length, sha256: sha, data: opts.file.buf,
    });
  }
  await addToJob(candidateId, opts.jobId, source, userEmail);
}
