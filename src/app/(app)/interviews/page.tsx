import Link from "next/link";
import { and, arrayContains, asc, desc, eq, gte, inArray, lt } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { FeedbackForm, FeedbackList } from "@/components/hiring/feedback";
import { TaskList } from "@/components/hiring/tasks";
import { loadTasks } from "@/lib/hiring/task-queries";
import { DocIcon } from "@/components/icons";
import { EmptyState, PageHeader } from "@/components/page-header";
import { requirePermission } from "@/lib/auth";
import { MODE, before, dateIst, one, timeIst } from "../hiring/fmt";

const { interviews, interviewFeedback, applications, candidates, jobOpenings, candidateFiles, hiringTasks } = schema;

/** Interviews this person is on the panel for: what they need to prepare, and a place to give feedback. */
export default async function MyInterviews({ searchParams }: PageProps<"/interviews">) {
  const session = await requirePermission("interviews");
  const sp = await searchParams;
  const past = one(sp.show) === "past";
  const cutoff = before(2 * 3600_000);
  const mine = arrayContains(interviews.panelUserIds, [session.userId]);

  const rows = await db.select({ iv: interviews, c: candidates, job: jobOpenings.title, scorecard: jobOpenings.scorecard })
    .from(interviews)
    .innerJoin(applications, eq(interviews.applicationId, applications.id))
    .innerJoin(candidates, eq(applications.candidateId, candidates.id))
    .innerJoin(jobOpenings, eq(applications.jobId, jobOpenings.id))
    .where(and(mine, past ? lt(interviews.scheduledAt, cutoff) : and(gte(interviews.scheduledAt, cutoff), eq(interviews.status, "scheduled"))))
    .orderBy(past ? desc(interviews.scheduledAt) : asc(interviews.scheduledAt)).limit(100);
  // Past interviews I'm on and haven't written feedback for yet.
  const pastMine = await db.select({ id: interviews.id }).from(interviews)
    .where(and(mine, lt(interviews.scheduledAt, cutoff), inArray(interviews.status, ["scheduled", "completed"])));
  const myFb = await db.select().from(interviewFeedback).where(eq(interviewFeedback.userId, session.userId));
  const pending = pastMine.filter((p) => !myFb.some((f) => f.interviewId === p.id));
  const myTasks = await loadTasks({ where: eq(hiringTasks.assigneeUserId, session.userId) });
  const cids = [...new Set(rows.map((r) => r.c.id))];
  const files = cids.length
    ? await db.select({ id: candidateFiles.id, candidateId: candidateFiles.candidateId, fileName: candidateFiles.fileName })
      .from(candidateFiles).where(inArray(candidateFiles.candidateId, cids)).orderBy(desc(candidateFiles.createdAt))
    : [];

  const tab = (href: string, label: string, on: boolean) => (
    <Link href={href} className={`rounded-md px-3 py-1.5 ${on ? "bg-brand-50 font-medium text-brand-700" : "text-slate-500"}`}>{label}</Link>
  );

  return (
    <div>
      <PageHeader title="My interviews" subtitle="Interviews HR has put you on. Open the CV before, give feedback after."
        actions={<div className="flex gap-1 text-sm">{tab("/interviews", "Upcoming", !past)}{tab("/interviews?show=past", `Past${pending.length ? ` (${pending.length} awaiting feedback)` : ""}`, past)}</div>} />
      <Flash error={sp.error} ok={sp.ok} />
      {pending.length > 0 && !past && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {pending.length} interview{pending.length === 1 ? " needs" : "s need"} your feedback. <Link href="/interviews?show=past" className="font-medium underline">Give feedback</Link>
        </p>
      )}
      {myTasks.length > 0 && (
        <section className="card mb-4 p-5">
          <h2 className="mb-2 font-semibold">Tasks for me</h2>
          <TaskList tasks={myTasks} back="/interviews" canManage={false} />
        </section>
      )}
      {rows.length === 0 ? (
        <div className="card"><EmptyState title={past ? "No past interviews" : "No interviews coming up"}>When HR adds you to an interview panel, it shows up here.</EmptyState></div>
      ) : (
        <div className="space-y-4">
          {rows.map(({ iv, c, job, scorecard }) => {
            const mineFb = myFb.find((f) => f.interviewId === iv.id);
            const cv = files.filter((f) => f.candidateId === c.id);
            const facts = [
              c.currentTitle && c.currentCompany ? `${c.currentTitle} at ${c.currentCompany}` : c.currentTitle || c.currentCompany,
              c.experienceYears != null ? `${c.experienceYears} yrs experience` : null,
              c.location, c.noticeDays != null ? `${c.noticeDays} days notice` : null,
            ].filter(Boolean);
            return (
              <article key={iv.id} className="card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium text-brand-700">{dateIst(iv.scheduledAt)}, {timeIst(iv.scheduledAt)} · {iv.durationMin} min</div>
                    <h2 className="mt-1 text-lg font-semibold">{c.name}</h2>
                    <div className="text-sm text-slate-600">{job} · {iv.round} · {MODE[iv.mode]}{iv.location ? ` · ${iv.location}` : ""}</div>
                    {facts.length > 0 && <div className="mt-1 text-sm text-slate-500">{facts.join(" · ")}</div>}
                    {c.skills.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">{c.skills.slice(0, 12).map((k) => <span key={k} className="badge bg-slate-100 text-slate-700">{k}</span>)}</div>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    {iv.status !== "scheduled" && (
                      <span className={`badge ${iv.status === "completed" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                        {iv.status === "no_show" ? "No show" : iv.status[0].toUpperCase() + iv.status.slice(1)}
                      </span>
                    )}
                    {cv.map((f) => (
                      <a key={f.id} href={`/hiring/files/${f.id}`} target="_blank" rel="noreferrer" className="btn-secondary text-sm">
                        <DocIcon className="h-4 w-4" /> {cv.length > 1 ? f.fileName : "Open CV"}
                      </a>
                    ))}
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap gap-x-4 text-sm">
                  <a className="text-brand-700 hover:underline" href={`/hiring/interviews/${iv.id}/ics`}>Add to my calendar (.ics)</a>
                </div>
                {mineFb && <FeedbackList list={[mineFb]} showSummary={false} />}

                <details className="mt-3" open={past && !mineFb}>
                  <summary className="cursor-pointer text-sm font-medium text-brand-700">{mineFb ? "Edit my feedback" : "Give feedback"}</summary>
                  <FeedbackForm interviewId={iv.id} candidateId={c.id} status={iv.status} mine={mineFb} scorecard={scorecard} fromMy />
                </details>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
