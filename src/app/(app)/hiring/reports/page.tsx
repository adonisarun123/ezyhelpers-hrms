import Link from "next/link";
import { and, desc, eq, gte, inArray, isNotNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { PageHeader } from "@/components/page-header";
import { funnel, sourceEffectiveness, timeToHire, type RApp } from "@/lib/hiring/reports";
import { getStages } from "@/lib/hiring/service";
import { before, one } from "../fmt";

const { applications, candidateEvents, jobOpenings } = schema;
const PERIODS: Record<string, { label: string; days: number | null }> = {
  "30": { label: "Last 30 days", days: 30 }, "90": { label: "Last 3 months", days: 90 },
  "365": { label: "Last 12 months", days: 365 }, all: { label: "All time", days: null },
};

export default async function Reports({ searchParams }: PageProps<"/hiring/reports">) {
  const sp = await searchParams;
  const period = PERIODS[one(sp.period)] ? one(sp.period) : "90";
  const jobId = Number(one(sp.job)) || 0;
  const since = PERIODS[period].days ? before(PERIODS[period].days! * 86_400_000) : null;
  const stages = await getStages();
  const jobs = await db.select({ id: jobOpenings.id, title: jobOpenings.title, openings: jobOpenings.openings, status: jobOpenings.status }).from(jobOpenings).orderBy(desc(jobOpenings.createdAt));
  const apps: RApp[] = await db.select({
    id: applications.id, jobId: applications.jobId, source: applications.source, stageId: applications.stageId,
    status: applications.status, appliedAt: applications.appliedAt, closedAt: applications.closedAt,
  }).from(applications).where(and(since ? gte(applications.appliedAt, since) : undefined, jobId ? eq(applications.jobId, jobId) : undefined));
  const ids = apps.map((a) => a.id);
  const events = ids.length ? await db.select({ applicationId: candidateEvents.applicationId, toStageId: candidateEvents.toStageId })
    .from(candidateEvents).where(and(inArray(candidateEvents.applicationId, ids), isNotNull(candidateEvents.toStageId))) : [];

  const tth = timeToHire(apps);
  const fun = funnel(apps, stages, events);
  const src = sourceEffectiveness(apps, stages, events);
  const maxF = Math.max(1, ...fun.map((f) => f.count));
  const rejected = apps.filter((a) => a.status === "rejected").length;
  const perJob = jobs.map((j) => {
    const a = apps.filter((x) => x.jobId === j.id);
    return { ...j, total: a.length, active: a.filter((x) => x.status === "active").length, hired: a.filter((x) => x.status === "hired").length, tth: timeToHire(a).average };
  }).filter((j) => j.total > 0);
  const pct = (n: number) => `${Math.round(n * 100)}%`;

  return (
    <div>
      <PageHeader title="Hiring reports" subtitle={`${PERIODS[period].label}, by date of application`}
        actions={<form className="flex gap-2">
          <select name="period" defaultValue={period} className="input" aria-label="Period">
            {Object.entries(PERIODS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <select name="job" defaultValue={jobId || ""} className="input" aria-label="Job">
            <option value="">All jobs</option>{jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
          </select>
          <button className="btn-secondary">Show</button>
        </form>} />

      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        {[
          { label: "Applications", value: String(apps.length) },
          { label: "Hired", value: String(tth.hires) },
          { label: "Avg. days to hire", value: tth.average == null ? "—" : String(tth.average), hint: tth.median != null ? `median ${tth.median}` : "" },
          { label: "Rejected", value: String(rejected) },
        ].map((s) => (
          <div key={s.label} className="card p-4">
            <div className="stat-label">{s.label}</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{s.value}</div>
            {s.hint && <div className="text-xs text-slate-500">{s.hint}</div>}
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-1 font-semibold">Pipeline funnel</h2>
          <p className="mb-4 text-xs text-slate-500">How many applications got at least this far.</p>
          <div className="space-y-2.5">
            {fun.map((f, i) => (
              <div key={f.stage}>
                <div className="mb-1 flex justify-between text-sm"><span>{f.stage}</span>
                  <span className="tabular-nums text-slate-600">{f.count}{i > 0 && fun[0].count ? <span className="text-slate-400"> · {pct(f.count / fun[0].count)}</span> : null}</span></div>
                <div className="h-2.5 rounded-full bg-slate-100"><div className="h-2.5 rounded-full bg-brand-500" style={{ width: `${(f.count / maxF) * 100}%` }} /></div>
              </div>
            ))}
          </div>
        </section>

        <section className="card overflow-x-auto">
          <div className="p-5 pb-2">
            <h2 className="font-semibold">Which portals work best</h2>
            <p className="text-xs text-slate-500">Interviewed means the candidate reached the interview stage.</p>
          </div>
          {src.length === 0 ? <p className="px-5 pb-5 text-sm text-slate-500">No applications in this period.</p> : (
            <table className="table">
              <thead><tr><th>Source</th><th className="text-right">Applied</th><th className="text-right">Interviewed</th><th className="text-right">Hired</th><th className="text-right">Hire rate</th><th className="text-right">Days to hire</th></tr></thead>
              <tbody>
                {src.map((r) => (
                  <tr key={r.source}>
                    <td className="font-medium">{r.source}</td>
                    <td className="text-right tabular-nums">{r.applications}</td>
                    <td className="text-right tabular-nums">{r.interviewed}</td>
                    <td className="text-right tabular-nums">{r.hired}</td>
                    <td className="text-right tabular-nums">{pct(r.hireRate)}</td>
                    <td className="text-right tabular-nums">{r.avgDaysToHire ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <section className="card mt-6 overflow-x-auto">
        <h2 className="p-5 pb-2 font-semibold">By job</h2>
        {perJob.length === 0 ? <p className="px-5 pb-5 text-sm text-slate-500">No applications in this period.</p> : (
          <table className="table">
            <thead><tr><th>Job</th><th className="text-right">Applications</th><th className="text-right">In progress</th><th className="text-right">Hired / openings</th><th className="text-right">Avg. days to hire</th></tr></thead>
            <tbody>
              {perJob.map((j) => (
                <tr key={j.id}>
                  <td><Link href={`/hiring/jobs/${j.id}`} className="font-medium hover:text-brand-700">{j.title}</Link></td>
                  <td className="text-right tabular-nums">{j.total}</td>
                  <td className="text-right tabular-nums">{j.active}</td>
                  <td className="text-right tabular-nums">{j.hired} / {j.openings}</td>
                  <td className="text-right tabular-nums">{j.tth ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
