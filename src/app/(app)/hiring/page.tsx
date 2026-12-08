import Link from "next/link";
import { and, asc, desc, eq, gte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { BriefcaseIcon, PlusIcon, UploadIcon } from "@/components/icons";
import { EmptyState, PageHeader } from "@/components/page-header";
import { getStages } from "@/lib/hiring/service";
import { JOB_STATUS, dateTimeIst, one } from "./fmt";

const { jobOpenings, applications, interviews, candidates } = schema;

export default async function HiringHome({ searchParams }: PageProps<"/hiring">) {
  const sp = await searchParams;
  const show = one(sp.show) || "active";
  const stages = await getStages();
  const jobs = await db.select().from(jobOpenings).orderBy(desc(jobOpenings.createdAt));
  const counts = await db.select({ jobId: applications.jobId, stageId: applications.stageId, n: sql<number>`count(*)::int` })
    .from(applications).where(eq(applications.status, "active")).groupBy(applications.jobId, applications.stageId);
  const hiredCounts = await db.select({ jobId: applications.jobId, n: sql<number>`count(*)::int` })
    .from(applications).where(eq(applications.status, "hired")).groupBy(applications.jobId);
  const now = new Date();
  const upcoming = await db.select({
    id: interviews.id, at: interviews.scheduledAt, round: interviews.round, name: candidates.name, cid: candidates.id, job: jobOpenings.title,
  }).from(interviews)
    .innerJoin(applications, eq(interviews.applicationId, applications.id))
    .innerJoin(candidates, eq(applications.candidateId, candidates.id))
    .innerJoin(jobOpenings, eq(applications.jobId, jobOpenings.id))
    .where(and(eq(interviews.status, "scheduled"), gte(interviews.scheduledAt, new Date(now.getTime() - 3600_000))))
    .orderBy(asc(interviews.scheduledAt)).limit(5);
  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(candidates);
  const [{ hires30 }] = await db.select({ hires30: sql<number>`count(*)::int` }).from(applications)
    .where(and(eq(applications.status, "hired"), gte(applications.closedAt, new Date(now.getTime() - 30 * 86_400_000))));

  const activeStages = stages.filter((s) => s.kind === "active");
  const list = jobs.filter((j) => (show === "all" ? true : show === "closed" ? j.status === "closed" : j.status !== "closed"));
  const inPipeline = counts.reduce((s, c) => s + c.n, 0);

  return (
    <div>
      <Flash error={sp.error} ok={sp.ok} />
      <PageHeader
        title="Hiring"
        subtitle="Job openings and where every candidate stands"
        actions={<>
          <Link href="/hiring/upload" className="btn-secondary"><UploadIcon className="h-4 w-4" /> Upload CVs</Link>
          <Link href="/hiring/jobs/new" className="btn"><PlusIcon className="h-4 w-4" /> New job</Link>
        </>}
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        {[
          { label: "Open jobs", value: jobs.filter((j) => j.status === "open").length },
          { label: "In pipeline", value: inPipeline },
          { label: "Candidate database", value: total },
          { label: "Hired in last 30 days", value: hires30 },
        ].map((s) => (
          <div key={s.label} className="card p-4">
            <div className="stat-label">{s.label}</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{s.value}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Job openings</h2>
            <div className="flex gap-1 text-sm">
              {[["active", "Current"], ["closed", "Closed"], ["all", "All"]].map(([v, l]) => (
                <Link key={v} href={v === "active" ? "/hiring" : `/hiring?show=${v}`}
                  className={`rounded-md px-2.5 py-1 ${show === v ? "bg-brand-50 font-medium text-brand-700" : "text-slate-500 hover:text-slate-800"}`}>{l}</Link>
              ))}
            </div>
          </div>
          {list.length === 0 ? (
            <div className="card">
              <EmptyState title={jobs.length ? "No jobs here" : "No job openings yet"}
                action={!jobs.length && <Link href="/hiring/jobs/new" className="btn">Create your first job</Link>}>
                {jobs.length ? "Try another filter." : "Create a job, then upload the CVs you downloaded from Indeed, Apna or WorkIndia."}
              </EmptyState>
            </div>
          ) : (
            <div className="space-y-3">
              {list.map((j) => {
                const per = (sid: number) => counts.find((c) => c.jobId === j.id && c.stageId === sid)?.n ?? 0;
                const hired = hiredCounts.find((h) => h.jobId === j.id)?.n ?? 0;
                const st = JOB_STATUS[j.status];
                return (
                  <Link key={j.id} href={`/hiring/jobs/${j.id}`} className="card block p-4 transition hover:border-brand-200 hover:shadow-sm">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-start gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700"><BriefcaseIcon /></span>
                        <div>
                          <div className="font-medium text-slate-900">{j.title}</div>
                          <div className="text-xs text-slate-500">
                            {[j.department, j.location, j.employmentType].filter(Boolean).join(" · ")}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-500">{hired}/{j.openings} hired</span>
                        <span className={`badge ${st.cls}`}>{st.label}</span>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {activeStages.map((s) => (
                        <span key={s.id} className={`rounded-md px-2 py-1 text-xs ${per(s.id) ? "bg-slate-100 text-slate-700" : "bg-slate-50 text-slate-400"}`}>
                          {s.name} <b className="tabular-nums">{per(s.id)}</b>
                        </span>
                      ))}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        <aside className="space-y-4">
          <div className="card p-4">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-semibold">Upcoming interviews</h2>
              <Link href="/hiring/interviews" className="text-xs text-brand-700 hover:underline">See all</Link>
            </div>
            {upcoming.length === 0 ? <p className="text-sm text-slate-500">Nothing scheduled.</p> : (
              <ul className="space-y-2.5">
                {upcoming.map((u) => (
                  <li key={u.id} className="text-sm">
                    <Link href={`/hiring/candidates/${u.cid}`} className="font-medium text-slate-800 hover:text-brand-700">{u.name}</Link>
                    <div className="text-xs text-slate-500">{dateTimeIst(u.at)} · {u.round} · {u.job}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="card space-y-2 p-4 text-sm">
            <h2 className="font-semibold">Add candidates</h2>
            <Link href="/hiring/upload" className="block text-brand-700 hover:underline">Upload CVs from portals</Link>
            <Link href="/hiring/import" className="block text-brand-700 hover:underline">Import an Excel list</Link>
            <Link href="/hiring/candidates/new" className="block text-brand-700 hover:underline">Add one by hand</Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
