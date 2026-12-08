import Link from "next/link";
import { and, asc, eq, gte, inArray } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { Board, type BoardCard } from "@/components/hiring/board";
import { PlusIcon, SearchIcon, UploadIcon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { getSources, getStages } from "@/lib/hiring/service";
import { setJobStatus } from "../../actions";
import { JOB_STATUS, dateTimeIst, daysAgo, lakhs, one } from "../../fmt";

const { jobOpenings, applications, candidates, interviews } = schema;

export default async function JobBoard({ params, searchParams }: PageProps<"/hiring/jobs/[id]">) {
  const id = Number((await params).id);
  const sp = await searchParams;
  const view = one(sp.view) || "board";
  const q = one(sp.q).trim().toLowerCase();
  const src = one(sp.source);
  const showClosed = one(sp.closed) === "1";
  const [job] = await db.select().from(jobOpenings).where(eq(jobOpenings.id, id));
  if (!job) notFound();
  const stages = await getStages();
  const sources = await getSources();

  const rows = await db.select({ app: applications, c: candidates }).from(applications)
    .innerJoin(candidates, eq(applications.candidateId, candidates.id))
    .where(eq(applications.jobId, id)).orderBy(asc(applications.stageChangedAt));
  const appIds = rows.map((r) => r.app.id);
  const nextIv = appIds.length ? await db.select().from(interviews)
    .where(and(inArray(interviews.applicationId, appIds), eq(interviews.status, "scheduled"), gte(interviews.scheduledAt, new Date())))
    .orderBy(asc(interviews.scheduledAt)) : [];

  const jobSkills = job.skills.map((s) => s.toLowerCase());
  const filtered = rows.filter(({ app, c }) =>
    (showClosed || app.status === "active" || app.status === "hired") &&
    app.status !== "withdrawn" &&
    (!src || (app.source ?? c.source) === src) &&
    (!q || [c.name, c.email, c.phone, c.location, c.currentTitle, c.currentCompany, ...c.skills].some((v) => v?.toLowerCase().includes(q))));

  const cards: BoardCard[] = filtered.map(({ app, c }) => {
    const match = jobSkills.length ? c.skills.filter((s) => jobSkills.includes(s.toLowerCase())).length : 0;
    const iv = nextIv.find((i) => i.applicationId === app.id);
    return {
      appId: app.id, candidateId: c.id, stageId: app.stageId, name: c.name,
      subtitle: [c.experienceYears != null ? `${c.experienceYears} yrs` : null, c.location, jobSkills.length ? `${match}/${jobSkills.length} skills` : null].filter(Boolean).join(" · "),
      source: app.source ?? c.source, rating: c.rating, days: daysAgo(app.stageChangedAt),
      nextInterview: iv ? dateTimeIst(iv.scheduledAt) : null,
    };
  });
  const boardStages = stages.filter((s) => showClosed || s.kind !== "rejected");
  const st = JOB_STATUS[job.status];
  const hired = rows.filter((r) => r.app.status === "hired").length;
  const base = `/hiring/jobs/${id}`;
  const qs = (o: Record<string, string>) => {
    const p = new URLSearchParams({ ...(q && { q }), ...(src && { source: src }), ...(showClosed && { closed: "1" }), ...(view !== "board" && { view }), ...o });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    const s = p.toString();
    return s ? `${base}?${s}` : base;
  };

  return (
    <div>
      <Flash error={sp.error} ok={sp.ok} />
      <PageHeader
        back={{ href: "/hiring", label: "Jobs" }}
        title={<span className="flex flex-wrap items-center gap-3">{job.title} <span className={`badge ${st.cls}`}>{st.label}</span></span>}
        subtitle={[job.department, job.location, job.employmentType, `${hired}/${job.openings} hired`,
          job.salaryMin || job.salaryMax ? `${lakhs(job.salaryMin)}–${lakhs(job.salaryMax)} a month` : null].filter(Boolean).join(" · ")}
        actions={<>
          <Link href={`/hiring/upload?job=${id}`} className="btn"><UploadIcon className="h-4 w-4" /> Upload CVs</Link>
          <Link href={`/hiring/candidates/new?job=${id}`} className="btn-secondary"><PlusIcon className="h-4 w-4" /> Add candidate</Link>
          <Link href={`/hiring/candidates?job=${id}&add=1`} className="btn-secondary">Add from database</Link>
          <Link href={`${base}/edit`} className="btn-secondary">Edit job</Link>
        </>}
      />

      <form className="card mb-4 grid gap-3 p-3 sm:grid-cols-[1fr_auto_auto_auto]" action={base}>
        {view !== "board" && <input type="hidden" name="view" value={view} />}
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input className="input pl-9" name="q" defaultValue={q} placeholder="Search name, skill, location…" aria-label="Search" />
        </div>
        <select className="input" name="source" defaultValue={src} aria-label="Source">
          <option value="">All sources</option>
          {sources.map((s) => <option key={s.id}>{s.name}</option>)}
        </select>
        <label className="flex items-center gap-2 px-2 text-sm text-slate-600">
          <input type="checkbox" name="closed" value="1" defaultChecked={showClosed} className="accent-brand-600" /> Show rejected
        </label>
        <div className="flex gap-2">
          <button className="btn-secondary" type="submit">Filter</button>
          <Link className="btn-secondary" href={qs({ view: view === "board" ? "list" : "" })}>{view === "board" ? "List view" : "Board view"}</Link>
        </div>
      </form>

      {rows.length === 0 ? (
        <div className="card p-8 text-center">
          <p className="font-medium text-slate-800">No candidates in this job yet</p>
          <p className="mt-1 text-sm text-slate-500">Upload the CVs you downloaded from the portals, or pick people already in your candidate database.</p>
          <div className="mt-4 flex justify-center gap-2">
            <Link href={`/hiring/upload?job=${id}`} className="btn">Upload CVs</Link>
            <Link href={`/hiring/candidates?job=${id}&add=1`} className="btn-secondary">Add from database</Link>
          </div>
        </div>
      ) : view === "board" ? (
        <>
          <p className="mb-2 text-xs text-slate-500">Drag a card to another column, or use the menu on the card.</p>
          <Board stages={boardStages} cards={cards} moveTo={stages} />
        </>
      ) : (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead><tr><th>Candidate</th><th>Stage</th><th>Source</th><th>Experience</th><th>In stage</th></tr></thead>
            <tbody>
              {cards.map((c) => (
                <tr key={c.appId}>
                  <td><Link className="font-medium hover:text-brand-700" href={`/hiring/candidates/${c.candidateId}`}>{c.name}</Link><div className="text-xs text-slate-500">{c.subtitle}</div></td>
                  <td>{stages.find((s) => s.id === c.stageId)?.name}</td>
                  <td>{c.source ?? "—"}</td>
                  <td>{rows.find((r) => r.app.id === c.appId)?.c.experienceYears ?? "—"}</td>
                  <td>{c.days}d</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_16rem]">
        <section className="card p-5">
          <h2 className="mb-2 font-semibold">Job description</h2>
          {job.description ? <p className="whitespace-pre-line text-sm text-slate-700">{job.description}</p> : <p className="text-sm text-slate-500">No description yet. <Link className="text-brand-700 hover:underline" href={`${base}/edit`}>Add one</Link>.</p>}
          {job.skills.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-1.5">{job.skills.map((s) => <span key={s} className="badge bg-slate-100 text-slate-700">{s}</span>)}</div>
          )}
        </section>
        <aside className="card space-y-2 p-5 text-sm">
          <h2 className="font-semibold">Job status</h2>
          {job.publicApply && job.status === "open" && (
            <p><Link href={`/careers/${id}`} target="_blank" className="text-brand-700 hover:underline">Open careers page ↗</Link></p>
          )}
          <form className="flex flex-col gap-2">
            {job.status !== "open" && <SubmitButton className="btn-secondary" formAction={setJobStatus.bind(null, id, "open")}>Reopen</SubmitButton>}
            {job.status === "open" && <SubmitButton className="btn-secondary" formAction={setJobStatus.bind(null, id, "on_hold")}>Put on hold</SubmitButton>}
            {job.status !== "closed" && <SubmitButton className="btn-danger" formAction={setJobStatus.bind(null, id, "closed")} confirm="Close this job? Candidates stay in the database.">Close job</SubmitButton>}
          </form>
        </aside>
      </div>
    </div>
  );
}
