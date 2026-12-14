import Link from "next/link";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { CandidateFields } from "@/components/hiring/candidate-fields";
import { EmailComposer } from "@/components/hiring/email-composer";
import { StarsInput } from "@/components/hiring/stars";
import { FeedbackForm, FeedbackList } from "@/components/hiring/feedback";
import { TaskForm, TaskList } from "@/components/hiring/tasks";
import { requirePermission } from "@/lib/auth";
import { interviewEvent } from "@/lib/hiring/calendar";
import { googleCalendarLink } from "@/lib/hiring/ics";
import { loadTasks } from "@/lib/hiring/task-queries";
import { AlertIcon, DownloadIcon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { findDuplicates, getSources, getStages } from "@/lib/hiring/service";
import { panelNames, panelOptions } from "@/lib/hiring/panel";
import {
  addCandidateToJob, addNote, deleteCandidate, mergeInto, moveFromForm, rateCandidate, scheduleInterview,
  setOfferStatus, updateCandidate, uploadCandidateCv, withdrawApplication, createOffer,
} from "../../actions";
import {
  addDocumentItem, deleteInterview, receiveDocument, removeDocumentItem, rescheduleInterview, startDocumentChecklist, undoDocument,
} from "../../more-actions";
import { MODE, dateIst, dateTimeIst, initials, one, timeIst } from "../../fmt";

const { candidates, applications, jobOpenings, interviews, interviewFeedback, offers, candidateEvents, candidateFiles, emailTemplates, candidateDocuments, hiringTasks } = schema;
const COMPANY = process.env.COMPANY_NAME ?? "EzyHelpers";

const OFFER_BADGE: Record<string, string> = {
  draft: "bg-slate-100 text-slate-600", sent: "bg-sky-50 text-sky-700", accepted: "bg-emerald-50 text-emerald-700",
  declined: "bg-red-50 text-red-700", withdrawn: "bg-slate-100 text-slate-500",
};

export default async function CandidatePage({ params, searchParams }: PageProps<"/hiring/candidates/[id]">) {
  const session = await requirePermission("hiring");
  const id = Number((await params).id);
  const sp = await searchParams;
  const [c] = await db.select().from(candidates).where(eq(candidates.id, id));
  if (!c) notFound();
  const stages = await getStages();
  const sources = await getSources();
  const apps = await db.select({ app: applications, job: jobOpenings }).from(applications)
    .innerJoin(jobOpenings, eq(applications.jobId, jobOpenings.id))
    .where(eq(applications.candidateId, id)).orderBy(desc(applications.appliedAt));
  const appIds = apps.map((a) => a.app.id);
  const ivs = appIds.length ? await db.select().from(interviews).where(inArray(interviews.applicationId, appIds)).orderBy(asc(interviews.scheduledAt)) : [];
  const [panel, names] = await Promise.all([panelOptions(), panelNames(ivs.flatMap((i) => i.panelUserIds))]);
  const fbs = ivs.length ? await db.select().from(interviewFeedback).where(inArray(interviewFeedback.interviewId, ivs.map((i) => i.id))).orderBy(asc(interviewFeedback.createdAt)) : [];
  const [openTasks, doneTasks] = await Promise.all([
    loadTasks({ where: eq(hiringTasks.candidateId, id) }),
    loadTasks({ where: eq(hiringTasks.candidateId, id), done: true, limit: 10 }),
  ]);
  const docs = await db.select({ id: candidateDocuments.id, name: candidateDocuments.name, receivedAt: candidateDocuments.receivedAt, receivedBy: candidateDocuments.receivedBy, note: candidateDocuments.note, fileName: candidateDocuments.fileName })
    .from(candidateDocuments).where(eq(candidateDocuments.candidateId, id)).orderBy(asc(candidateDocuments.id));
  const offs = appIds.length ? await db.select().from(offers).where(inArray(offers.applicationId, appIds)).orderBy(desc(offers.createdAt)) : [];
  const events = await db.select().from(candidateEvents).where(eq(candidateEvents.candidateId, id)).orderBy(desc(candidateEvents.createdAt));
  const files = await db.select({ id: candidateFiles.id, fileName: candidateFiles.fileName, size: candidateFiles.size, createdAt: candidateFiles.createdAt, mimeType: candidateFiles.mimeType })
    .from(candidateFiles).where(eq(candidateFiles.candidateId, id)).orderBy(desc(candidateFiles.createdAt));
  const templates = await db.select().from(emailTemplates).orderBy(asc(emailTemplates.id));
  const dups = await findDuplicates(c.email, c.phone, id);
  const openJobs = await db.select({ id: jobOpenings.id, title: jobOpenings.title }).from(jobOpenings).where(eq(jobOpenings.status, "open"));
  const notIn = openJobs.filter((j) => !apps.some((a) => a.job.id === j.id));
  const activeApps = apps.filter((a) => a.app.status === "active");
  const hiredApp = apps.find((a) => a.app.status === "hired");
  const stageName = (sid: number | null) => stages.find((s) => s.id === sid)?.name ?? "";
  const jobOfApp = (appId: number) => apps.find((a) => a.app.id === appId)?.job;
  const atOffer = !!hiredApp || offs.some((o) => o.status === "accepted") || activeApps.some((a) => /offer/i.test(stageName(a.app.stageId)));
  const docsLeft = docs.filter((d) => !d.receivedAt).length;
  const istDate = (d: Date) => new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);
  const istTime = (d: Date) => new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(11, 16);

  const ivFocus = ivs.find((i) => i.id === Number(one(sp.interview))) ?? ivs.filter((i) => i.status === "scheduled").at(-1);
  const offerFocus = offs[0];
  const focusApp = apps.find((a) => a.app.id === (ivFocus?.applicationId ?? offerFocus?.applicationId)) ?? activeApps[0] ?? apps[0];
  const vars: Record<string, string> = {
    candidate_name: c.name, company_name: COMPANY, job_title: focusApp?.job.title ?? "",
    interview_date: ivFocus ? dateIst(ivFocus.scheduledAt) : "", interview_time: ivFocus ? timeIst(ivFocus.scheduledAt) : "",
    interview_location: ivFocus ? [MODE[ivFocus.mode], ivFocus.location].filter(Boolean).join(", ") : "",
    offer_designation: offerFocus?.designation ?? "", offer_ctc: offerFocus ? `₹${offerFocus.ctcAnnual.toLocaleString("en-IN")}` : "",
    joining_date: offerFocus?.joiningDate ? dateIst(new Date(`${offerFocus.joiningDate}T00:00:00+05:30`)) : "",
  };
  const emailOpen = !!one(sp.email);
  const appSelect = (name = "appId") => (
    <select name={name} className="input" defaultValue={focusApp?.app.id} required>
      {apps.map((a) => <option key={a.app.id} value={a.app.id}>{a.job.title}</option>)}
    </select>
  );

  return (
    <div>
      <Flash error={sp.error} ok={sp.ok} />
      <PageHeader
        back={{ href: "/hiring/candidates", label: "Candidates" }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-50 text-sm font-semibold text-brand-700">{initials(c.name)}</span>
            {c.name}
            {c.source && <span className="badge bg-sky-50 text-sky-700">{c.source}</span>}
            {c.employeeId && <Link href={`/employees/${c.employeeId}`} className="badge bg-emerald-50 text-emerald-700">Employee ↗</Link>}
          </span>
        }
        subtitle={[c.currentTitle, c.currentCompany, c.experienceYears != null ? `${c.experienceYears} yrs experience` : null, c.location].filter(Boolean).join(" · ")}
        actions={<>
          {hiredApp && !c.employeeId && <Link href={`/hiring/candidates/${id}/hire`} className="btn">Add as employee</Link>}
          <a href="#email" className="btn-secondary">Email</a>
          {c.phone && <a href={`tel:${c.phone.replace(/\s/g, "")}`} className="btn-secondary">Call</a>}
          {c.phone && <a href={`https://wa.me/91${c.phoneKey}`} target="_blank" rel="noreferrer" className="btn-secondary">WhatsApp</a>}
        </>}
      />

      {dups.length > 0 && (
        <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="flex items-center gap-2 font-medium"><AlertIcon className="h-4 w-4" /> Possible duplicate: same phone or email as</p>
          <ul className="mt-2 space-y-2">
            {dups.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3">
                <Link href={`/hiring/candidates/${d.id}`} className="font-medium underline">{d.name}</Link>
                <span className="text-amber-800">{[d.phone, d.email, d.source].filter(Boolean).join(" · ")}</span>
                <form action={mergeInto.bind(null, id)}>
                  <input type="hidden" name="dupId" value={d.id} />
                  <SubmitButton className="btn-secondary !py-1 text-xs" confirm={`Merge ${d.name} into this profile? Their CVs, jobs and history move here and the other profile is removed.`}>Merge into this profile</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          {/* Jobs */}
          <section className="card p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">Jobs</h2>
              {notIn.length > 0 && (
                <form action={addCandidateToJob.bind(null, id)} className="flex gap-2">
                  <select name="jobId" className="input !py-1.5" aria-label="Job">
                    {notIn.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
                  </select>
                  <SubmitButton className="btn-secondary !py-1.5 whitespace-nowrap">Add to job</SubmitButton>
                </form>
              )}
            </div>
            {apps.length === 0 ? <p className="text-sm text-slate-500">Not in any job yet.</p> : (
              <ul className="divide-y divide-slate-100">
                {apps.map(({ app, job }) => (
                  <li key={app.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <Link href={`/hiring/jobs/${job.id}`} className="font-medium hover:text-brand-700">{job.title}</Link>
                      <div className="text-xs text-slate-500">
                        Applied {dateIst(app.appliedAt)}{app.source ? ` via ${app.source}` : ""}
                        {app.status === "rejected" && app.rejectReason ? ` · Reason: ${app.rejectReason}` : ""}
                      </div>
                    </div>
                    {app.status === "withdrawn" ? <span className="badge bg-slate-100 text-slate-600">Withdrew</span> : (
                      <form action={moveFromForm} className="flex items-center gap-2">
                        <input type="hidden" name="appId" value={app.id} />
                        <input type="hidden" name="back" value={`/hiring/candidates/${id}`} />
                        <select name="stageId" defaultValue={app.stageId} className="input !py-1.5" aria-label="Stage">
                          {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                        <SubmitButton className="btn-secondary !py-1.5">Move</SubmitButton>
                        {app.status === "active" && (
                          <SubmitButton className="text-xs text-slate-500 hover:text-red-700" formAction={withdrawApplication.bind(null, app.id, id)} confirm="Mark that the candidate withdrew from this job?">Withdrew</SubmitButton>
                        )}
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Interviews */}
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Interviews</h2>
            {ivs.length === 0 && <p className="mb-3 text-sm text-slate-500">No interviews yet.</p>}
            <ul className="space-y-3">
              {ivs.map((iv) => (
                <li key={iv.id} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-medium">{iv.round}</span>
                      <span className="text-sm text-slate-500"> · {dateTimeIst(iv.scheduledAt)} · {iv.durationMin} min · {MODE[iv.mode]}{iv.location ? ` · ${iv.location}` : ""}</span>
                      {iv.interviewers && <div className="text-xs text-slate-500">With {iv.interviewers}</div>}
                      {iv.panelUserIds.length > 0 && <div className="text-xs text-slate-500">Panel: {iv.panelUserIds.map((u) => names.get(u) ?? "removed user").join(", ")}</div>}
                    </div>
                    <span className={`badge ${iv.status === "scheduled" ? "bg-violet-50 text-violet-700" : iv.status === "completed" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                      {iv.status === "no_show" ? "No show" : iv.status[0].toUpperCase() + iv.status.slice(1)}
                    </span>
                  </div>
                  <FeedbackList list={fbs.filter((f) => f.interviewId === iv.id)} />
                  {iv.status === "scheduled" && iv.panelUserIds.some((u) => !fbs.some((f) => f.interviewId === iv.id && f.userId === u)) && iv.scheduledAt < new Date() && (
                    <p className="mt-1 text-xs text-amber-700">Waiting for feedback from {iv.panelUserIds.filter((u) => !fbs.some((f) => f.interviewId === iv.id && f.userId === u)).map((u) => names.get(u) ?? "removed user").join(", ")}</p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    <a className="text-brand-700 hover:underline" href={`/hiring/interviews/${iv.id}/ics`}>Calendar invite (.ics)</a>
                    <a className="text-brand-700 hover:underline" target="_blank" rel="noreferrer" href={googleCalendarLink(interviewEvent(iv, c.name, jobOfApp(iv.applicationId)?.title ?? ""))}>Add to Google Calendar</a>
                  </div>
                  <details className="mt-2">
                    <summary className="cursor-pointer text-sm text-brand-700">{fbs.some((f) => f.interviewId === iv.id && f.userId === session.userId) ? "Edit my feedback" : "Record my feedback"}</summary>
                    <FeedbackForm interviewId={iv.id} candidateId={id} status={iv.status}
                      mine={fbs.find((f) => f.interviewId === iv.id && f.userId === session.userId)}
                      scorecard={jobOfApp(iv.applicationId)?.scorecard ?? []} />
                  </details>
                  <details className="mt-1">
                    <summary className="cursor-pointer text-sm text-brand-700">Reschedule or change</summary>
                    <form action={rescheduleInterview.bind(null, iv.id)} className="mt-3 grid gap-3 sm:grid-cols-2">
                      <div><label className="label">Round</label><input name="round" className="input" defaultValue={iv.round} /></div>
                      <div><label className="label">How</label>
                        <select name="mode" className="input" defaultValue={iv.mode}>{Object.entries(MODE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
                      <div><label className="label">Date</label><input name="date" type="date" className="input" required defaultValue={istDate(iv.scheduledAt)} /></div>
                      <div><label className="label">Time (IST)</label><input name="time" type="time" className="input" required defaultValue={istTime(iv.scheduledAt)} /></div>
                      <div><label className="label">Length (minutes)</label><input name="durationMin" type="number" className="input" defaultValue={iv.durationMin} /></div>
                      <div><label className="label">Address or meeting link</label><input name="location" className="input" defaultValue={iv.location ?? ""} /></div>
                      <div className="sm:col-span-2"><label className="label">Other interviewers (no login)</label><input name="interviewers" className="input" defaultValue={iv.interviewers ?? ""} /></div>
                      {panel.length > 0 && (
                        <fieldset className="sm:col-span-2">
                          <legend className="label">Panel</legend>
                          <div className="flex flex-wrap gap-2">
                            {panel.map((p) => (
                              <label key={p.id} className="flex cursor-pointer items-center gap-2 rounded-full border border-slate-200 px-3 py-1.5 text-sm hover:border-brand-600 has-checked:border-brand-600 has-checked:bg-brand-50">
                                <input type="checkbox" name="panel" value={p.id} defaultChecked={iv.panelUserIds.includes(p.id)} className="h-4 w-4 accent-brand-600" />
                                {p.label}
                              </label>
                            ))}
                          </div>
                        </fieldset>
                      )}
                      <div className="flex flex-wrap gap-2 sm:col-span-2">
                        <SubmitButton pendingText="Saving…">Save changes</SubmitButton>
                        <SubmitButton className="btn-danger" formAction={deleteInterview.bind(null, iv.id)} confirm="Delete this interview and all feedback on it? To keep a record, mark it Cancelled instead.">Delete interview</SubmitButton>
                      </div>
                    </form>
                  </details>
                </li>
              ))}
            </ul>
            {apps.length > 0 ? (
              <details className="mt-3" open={one(sp.schedule) === "1"}>
                <summary className="btn-secondary cursor-pointer list-none">Schedule an interview</summary>
                <form action={scheduleInterview.bind(null, id)} className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div><label className="label">Job</label>{appSelect()}</div>
                  <div><label className="label" htmlFor="round">Round</label><input id="round" name="round" className="input" defaultValue={ivs.length ? `Round ${ivs.length + 1}` : "First interview"} /></div>
                  <div><label className="label" htmlFor="date">Date</label><input id="date" name="date" type="date" className="input" required /></div>
                  <div><label className="label" htmlFor="time">Time (IST)</label><input id="time" name="time" type="time" className="input" required defaultValue="11:00" /></div>
                  <div><label className="label" htmlFor="mode">How</label>
                    <select id="mode" name="mode" className="input">{Object.entries(MODE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
                  <div><label className="label" htmlFor="durationMin">Length (minutes)</label><input id="durationMin" name="durationMin" type="number" className="input" defaultValue={30} /></div>
                  <div><label className="label" htmlFor="location">Address or meeting link</label><input id="location" name="location" className="input" /></div>
                  <div><label className="label" htmlFor="interviewers">Other interviewers (no login)</label><input id="interviewers" name="interviewers" className="input" placeholder="Optional" /></div>
                  {panel.length > 0 && (
                    <fieldset className="sm:col-span-2">
                      <legend className="label">Panel: who interviews (they see it under My interviews and give feedback)</legend>
                      <div className="flex flex-wrap gap-2">
                        {panel.map((p) => (
                          <label key={p.id} className="flex cursor-pointer items-center gap-2 rounded-full border border-slate-200 px-3 py-1.5 text-sm hover:border-brand-600 has-checked:border-brand-600 has-checked:bg-brand-50">
                            <input type="checkbox" name="panel" value={p.id} className="h-4 w-4 accent-brand-600" />
                            {p.label}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  )}
                  <div className="sm:col-span-2"><SubmitButton pendingText="Scheduling…">Schedule</SubmitButton></div>
                </form>
              </details>
            ) : <p className="text-sm text-slate-500">Add the candidate to a job to schedule interviews.</p>}
          </section>

          {/* Offers */}
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Offer</h2>
            {offs.map((o) => (
              <div key={o.id} className="mb-3 rounded-lg border border-slate-200 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-medium">{o.designation}</span>
                    <span className="text-sm text-slate-500"> · ₹{o.ctcAnnual.toLocaleString("en-IN")} a year{o.joiningDate ? ` · joins ${dateIst(new Date(`${o.joiningDate}T00:00:00+05:30`))}` : ""}</span>
                  </div>
                  <span className={`badge ${OFFER_BADGE[o.status]}`}>{o.status[0].toUpperCase() + o.status.slice(1)}</span>
                </div>
                {o.notes && <p className="mt-1 text-sm text-slate-600">{o.notes}</p>}
                <form className="mt-3 flex flex-wrap gap-2">
                  <a href={`/hiring/offers/${o.id}/pdf`} className="btn-secondary !py-1.5"><DownloadIcon className="h-4 w-4" /> Offer letter PDF</a>
                  {o.status === "draft" && <SubmitButton className="btn-secondary !py-1.5" formAction={setOfferStatus.bind(null, o.id, id, "sent")}>Mark sent</SubmitButton>}
                  {(o.status === "draft" || o.status === "sent") && <>
                    <SubmitButton className="btn !py-1.5" formAction={setOfferStatus.bind(null, o.id, id, "accepted")}>Accepted</SubmitButton>
                    <SubmitButton className="btn-secondary !py-1.5" formAction={setOfferStatus.bind(null, o.id, id, "declined")}>Declined</SubmitButton>
                    <SubmitButton className="btn-secondary !py-1.5" formAction={setOfferStatus.bind(null, o.id, id, "withdrawn")} confirm="Withdraw this offer?">Withdraw</SubmitButton>
                  </>}
                </form>
              </div>
            ))}
            {apps.length > 0 ? (
              <details open={offs.length === 0 && activeApps.some((a) => /offer/i.test(stageName(a.app.stageId)))}>
                <summary className="btn-secondary cursor-pointer list-none">{offs.length ? "Make a new offer" : "Make an offer"}</summary>
                <form action={createOffer.bind(null, id)} className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div><label className="label">Job</label>{appSelect()}</div>
                  <div><label className="label" htmlFor="designation">Designation</label><input id="designation" name="designation" className="input" required defaultValue={focusApp?.job.title} /></div>
                  <div><label className="label" htmlFor="ctcAnnual">Annual CTC (₹)</label><input id="ctcAnnual" name="ctcAnnual" inputMode="numeric" className="input" required /></div>
                  <div><label className="label" htmlFor="joiningDate">Joining date</label><input id="joiningDate" name="joiningDate" type="date" className="input" /></div>
                  <div><label className="label" htmlFor="expiresOn">Offer valid until</label><input id="expiresOn" name="expiresOn" type="date" className="input" /></div>
                  <div><label className="label" htmlFor="notes">Notes</label><input id="notes" name="notes" className="input" placeholder="Probation, benefits…" /></div>
                  <div className="sm:col-span-2"><SubmitButton pendingText="Saving…">Create offer</SubmitButton></div>
                </form>
              </details>
            ) : <p className="text-sm text-slate-500">Add the candidate to a job to make an offer.</p>}
          </section>

          {/* Tasks */}
          <section id="tasks" className="card scroll-mt-6 p-5">
            <h2 className="mb-3 font-semibold">Tasks</h2>
            <TaskForm back={`/hiring/candidates/${id}#tasks`} people={panel} candidateId={id} me={session.userId} />
            <div className="mt-3"><TaskList tasks={openTasks} back={`/hiring/candidates/${id}#tasks`} showCandidate={false} /></div>
            {doneTasks.length > 0 && (
              <details className="mt-2"><summary className="cursor-pointer text-sm text-slate-500">Done ({doneTasks.length})</summary>
                <TaskList tasks={doneTasks} back={`/hiring/candidates/${id}#tasks`} showCandidate={false} /></details>
            )}
          </section>

          {/* Joining documents */}
          {(atOffer || docs.length > 0) && (
            <section id="documents" className="card scroll-mt-6 p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">Joining documents</h2>
                {docs.length > 0 && <span className={`badge ${docsLeft ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-700"}`}>{docsLeft ? `${docsLeft} of ${docs.length} still needed` : "All received"}</span>}
              </div>
              {docs.length === 0 ? (
                <form action={startDocumentChecklist.bind(null, id)}>
                  <p className="mb-2 text-sm text-slate-500">Track Aadhaar, PAN, bank details and the rest before they join.</p>
                  <SubmitButton className="btn-secondary">Start the documents checklist</SubmitButton>
                </form>
              ) : (
                <>
                  <ul className="divide-y divide-slate-100">
                    {docs.map((d) => (
                      <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                        <div className="min-w-0">
                          <span className={d.receivedAt ? "text-slate-800" : "font-medium text-slate-900"}>{d.receivedAt ? "✓ " : ""}{d.name}</span>
                          {d.receivedAt && <div className="text-xs text-slate-500">Received {dateIst(d.receivedAt)}{d.note ? ` · ${d.note}` : ""}{d.fileName ? <> · <a className="text-brand-700 hover:underline" href={`/hiring/documents/${d.id}`} target="_blank" rel="noreferrer">{d.fileName}</a></> : null}</div>}
                        </div>
                        {d.receivedAt ? (
                          <form><SubmitButton className="text-xs text-slate-500 hover:text-red-700" formAction={undoDocument.bind(null, d.id)} confirm="Mark as not received? Any attached file is removed.">Undo</SubmitButton></form>
                        ) : (
                          <form action={receiveDocument.bind(null, d.id)} className="flex flex-wrap items-center gap-2">
                            <input name="file" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" className="max-w-48 text-xs file:mr-2 file:rounded file:border-0 file:bg-brand-50 file:px-2 file:py-1 file:text-brand-700" aria-label={`${d.name} file (optional)`} />
                            <input name="note" className="input !w-32 !py-1 text-xs" placeholder="Note (optional)" aria-label="Note" />
                            <SubmitButton className="btn-secondary !py-1 text-xs" pendingText="Saving…">Received</SubmitButton>
                            <SubmitButton className="text-xs text-slate-400 hover:text-red-700" formAction={removeDocumentItem.bind(null, d.id)} confirm={`Remove "${d.name}" from the checklist?`}>Not needed</SubmitButton>
                          </form>
                        )}
                      </li>
                    ))}
                  </ul>
                  <form action={addDocumentItem.bind(null, id)} className="mt-3 flex gap-2">
                    <input name="name" className="input !py-1.5" placeholder="Another document, e.g. Police verification" aria-label="Document name" />
                    <SubmitButton className="btn-secondary !py-1.5 whitespace-nowrap">Add</SubmitButton>
                  </form>
                  <p className="mt-2 text-xs text-slate-500">Files are kept with the candidate and only HR can open them.</p>
                </>
              )}
            </section>
          )}

          {/* Email */}
          <section id="email" className="card scroll-mt-6 p-5">
            <details open={emailOpen}>
              <summary className="cursor-pointer font-semibold">Send an email</summary>
              <div className="mt-3">
                <EmailComposer candidateId={id} to={c.email} templates={templates} vars={vars} initial={one(sp.email)} />
              </div>
            </details>
          </section>

          {/* Timeline */}
          <section id="timeline" className="card scroll-mt-6 p-5">
            <h2 className="mb-3 font-semibold">Notes and history</h2>
            <form action={addNote.bind(null, id)} className="mb-4 flex flex-col gap-2">
              <textarea name="note" className="input min-h-20" placeholder="Add a note: phone screen summary, salary talk, availability…" />
              <div><SubmitButton className="btn-secondary">Add note</SubmitButton></div>
            </form>
            <ol className="space-y-3 border-l border-slate-200 pl-4">
              {events.map((e) => (
                <li key={e.id} className="relative text-sm">
                  <span className={`absolute top-1.5 -left-[21px] h-2.5 w-2.5 rounded-full ${e.type === "note" ? "bg-amber-400" : e.type === "stage" ? "bg-brand-500" : "bg-slate-300"}`} />
                  <div className="text-slate-800">
                    {e.type === "stage" && e.toStageId ? <>Moved{e.fromStageId ? <> from <b>{stageName(e.fromStageId)}</b></> : null} to <b>{stageName(e.toStageId)}</b>{e.text ? ` (${e.text})` : ""}</> : <span className="whitespace-pre-line">{e.text}</span>}
                  </div>
                  <div className="text-xs text-slate-400">{dateTimeIst(e.createdAt)}{e.userEmail ? ` · ${e.userEmail}` : ""}</div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="space-y-6">
          <section className="card p-5">
            <h2 className="mb-2 font-semibold">Rating</h2>
            <StarsInput value={c.rating} onRate={rateCandidate.bind(null, id)} />
            {c.skills.length > 0 && <div className="mt-4 flex flex-wrap gap-1.5">{c.skills.map((s) => <span key={s} className="badge bg-slate-100 text-slate-700">{s}</span>)}</div>}
            {c.tags.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{c.tags.map((s) => <span key={s} className="badge bg-amber-50 text-amber-800">{s}</span>)}</div>}
            <dl className="mt-4 space-y-1.5 text-sm">
              {[["Mobile", c.phone], ["Email", c.email], ["Current salary", c.currentCtc ? `₹${c.currentCtc.toLocaleString("en-IN")}/month` : null],
                ["Expected", c.expectedCtc ? `₹${c.expectedCtc.toLocaleString("en-IN")}/month` : null], ["Notice", c.noticeDays != null ? `${c.noticeDays} days` : null],
                ["Source", [c.source, c.sourceDetail].filter(Boolean).join(" · ") || null]].filter(([, v]) => v).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3"><dt className="text-slate-500">{k}</dt><dd className="truncate text-right text-slate-800">{v}</dd></div>
              ))}
              {c.linkedinUrl && <a href={c.linkedinUrl} target="_blank" rel="noreferrer" className="block text-brand-700 hover:underline">Profile link ↗</a>}
            </dl>
          </section>

          <section className="card p-5">
            <h2 className="mb-2 font-semibold">CV</h2>
            {files.length === 0 ? <p className="text-sm text-slate-500">No CV uploaded.</p> : (
              <ul className="space-y-2 text-sm">
                {files.map((f, i) => (
                  <li key={f.id} className="flex items-center justify-between gap-2">
                    <a href={`/hiring/files/${f.id}`} target="_blank" className="min-w-0 truncate text-brand-700 hover:underline">{f.fileName}</a>
                    <span className="shrink-0 text-xs text-slate-400">{i === 0 ? "Latest · " : ""}{dateIst(f.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
            <form action={uploadCandidateCv.bind(null, id)} className="mt-3 space-y-2">
              <input name="cv" type="file" accept=".pdf,.doc,.docx,.txt,.rtf" className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-1.5 file:text-brand-700" aria-label="CV file" />
              <SubmitButton className="btn-secondary !py-1.5" pendingText="Uploading…">Upload new CV</SubmitButton>
            </form>
            {c.resumeText && (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm text-brand-700">Show CV text</summary>
                <pre className="mt-2 max-h-96 overflow-auto rounded-md bg-slate-50 p-2 text-xs whitespace-pre-wrap text-slate-700">{c.resumeText.slice(0, 20000)}</pre>
              </details>
            )}
          </section>

          <section className="card p-5">
            <details>
              <summary className="cursor-pointer font-semibold">Edit details</summary>
              <form action={updateCandidate.bind(null, id)} className="mt-3 space-y-4">
                <CandidateFields c={c} sources={sources.map((s) => s.name)} narrow />
                <SubmitButton pendingText="Saving…">Save details</SubmitButton>
              </form>
            </details>
          </section>

          <form>
            <SubmitButton className="btn-danger w-full" formAction={deleteCandidate.bind(null, id)}
              confirm={`Delete ${c.name} with their CVs, interviews and history? This can't be undone.`}>Delete candidate</SubmitButton>
          </form>
        </aside>
      </div>
    </div>
  );
}
