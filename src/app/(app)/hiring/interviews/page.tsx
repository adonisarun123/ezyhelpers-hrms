import Link from "next/link";
import { and, asc, desc, eq, gte, lt } from "drizzle-orm";
import { db, schema } from "@/db";
import { EmptyState, PageHeader } from "@/components/page-header";
import { MODE, before, dateIst, one, timeIst } from "../fmt";

const { interviews, applications, candidates, jobOpenings } = schema;

export default async function Interviews({ searchParams }: PageProps<"/hiring/interviews">) {
  const sp = await searchParams;
  const past = one(sp.show) === "past";
  const now = before(2 * 3600_000);
  const rows = await db.select({ iv: interviews, name: candidates.name, cid: candidates.id, phone: candidates.phone, job: jobOpenings.title })
    .from(interviews)
    .innerJoin(applications, eq(interviews.applicationId, applications.id))
    .innerJoin(candidates, eq(applications.candidateId, candidates.id))
    .innerJoin(jobOpenings, eq(applications.jobId, jobOpenings.id))
    .where(past ? lt(interviews.scheduledAt, now) : and(gte(interviews.scheduledAt, now), eq(interviews.status, "scheduled")))
    .orderBy(past ? desc(interviews.scheduledAt) : asc(interviews.scheduledAt)).limit(200);
  const pendingFeedback = await db.select({ id: interviews.id }).from(interviews)
    .where(and(lt(interviews.scheduledAt, now), eq(interviews.status, "scheduled")));

  const byDay = new Map<string, typeof rows>();
  for (const r of rows) {
    const k = dateIst(r.iv.scheduledAt);
    byDay.set(k, [...(byDay.get(k) ?? []), r]);
  }

  return (
    <div>
      <PageHeader title="Interviews" subtitle={past ? "Past interviews" : "Coming up"}
        actions={<div className="flex gap-1 text-sm">
          <Link href="/hiring/interviews" className={`rounded-md px-3 py-1.5 ${!past ? "bg-brand-50 font-medium text-brand-700" : "text-slate-500"}`}>Upcoming</Link>
          <Link href="/hiring/interviews?show=past" className={`rounded-md px-3 py-1.5 ${past ? "bg-brand-50 font-medium text-brand-700" : "text-slate-500"}`}>Past</Link>
        </div>} />
      {pendingFeedback.length > 0 && !past && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {pendingFeedback.length} past interview{pendingFeedback.length === 1 ? " needs" : "s need"} feedback. <Link href="/hiring/interviews?show=past" className="font-medium underline">Review them</Link>
        </p>
      )}
      {rows.length === 0 ? (
        <div className="card"><EmptyState title={past ? "No past interviews" : "No interviews scheduled"}>Schedule interviews from a candidate&apos;s page.</EmptyState></div>
      ) : (
        <div className="space-y-5">
          {[...byDay.entries()].map(([day, list]) => (
            <section key={day}>
              <h2 className="mb-2 text-sm font-semibold text-slate-600">{day}</h2>
              <div className="card divide-y divide-slate-100">
                {list.map(({ iv, name, cid, phone, job }) => (
                  <Link key={iv.id} href={`/hiring/candidates/${cid}`} className="flex flex-wrap items-center gap-4 px-4 py-3 hover:bg-slate-50">
                    <span className="w-20 font-medium tabular-nums text-brand-700">{timeIst(iv.scheduledAt)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-slate-900">{name}</span>
                      <span className="block text-xs text-slate-500">{job} · {iv.round} · {MODE[iv.mode]}{iv.location ? ` · ${iv.location}` : ""}{phone ? ` · ${phone}` : ""}</span>
                    </span>
                    {iv.interviewers && <span className="text-xs text-slate-500">With {iv.interviewers}</span>}
                    {past && <span className={`badge ${iv.status === "scheduled" ? "bg-amber-50 text-amber-800" : iv.status === "completed" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                      {iv.status === "scheduled" ? "Needs feedback" : iv.status === "no_show" ? "No show" : iv.status}{iv.rating ? ` · ${iv.rating}★` : ""}
                    </span>}
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
