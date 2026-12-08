import Link from "next/link";
import { and, desc, eq, gte, ilike, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { StarsDisplay } from "@/components/hiring/stars";
import { PlusIcon, SearchIcon, UploadIcon } from "@/components/icons";
import { EmptyState, PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { getSources, getStages } from "@/lib/hiring/service";
import { addManyToJob } from "../actions";
import { dateIst, initials, one } from "../fmt";

const { candidates, applications, jobOpenings } = schema;
const PAGE = 50;

export default async function Candidates({ searchParams }: PageProps<"/hiring/candidates">) {
  const sp = await searchParams;
  const q = one(sp.q).trim();
  const source = one(sp.source);
  const jobId = Number(one(sp.job)) || 0;
  const stageId = Number(one(sp.stage)) || 0;
  const minExp = one(sp.minExp);
  const maxExp = one(sp.maxExp);
  const location = one(sp.location).trim();
  const minRating = Number(one(sp.rating)) || 0;
  const addMode = one(sp.add) === "1" && jobId > 0;
  const page = Math.max(1, Number(one(sp.page)) || 1);

  const sources = await getSources();
  const stages = await getStages();
  const jobs = await db.select({ id: jobOpenings.id, title: jobOpenings.title, status: jobOpenings.status }).from(jobOpenings).orderBy(desc(jobOpenings.createdAt));
  const addJob = addMode ? jobs.find((j) => j.id === jobId) : undefined;

  const conds: (SQL | undefined)[] = [];
  if (q) {
    const like = `%${q.replace(/[%_]/g, "\\$&")}%`;
    const digits = q.replace(/\D/g, "");
    conds.push(or(
      ilike(candidates.name, like), ilike(candidates.email, like), ilike(candidates.currentCompany, like),
      ilike(candidates.currentTitle, like), ilike(candidates.location, like), ilike(candidates.resumeText, like),
      sql`array_to_string(${candidates.skills}, ',') ilike ${like}`, sql`array_to_string(${candidates.tags}, ',') ilike ${like}`,
      digits.length >= 5 ? ilike(candidates.phoneKey, `%${digits.slice(-10)}%`) : undefined,
    ));
  }
  if (source) conds.push(eq(candidates.source, source));
  if (location) conds.push(ilike(candidates.location, `%${location}%`));
  if (minExp) conds.push(gte(candidates.experienceYears, Number(minExp)));
  if (maxExp) conds.push(lte(candidates.experienceYears, Number(maxExp)));
  if (minRating) conds.push(gte(candidates.rating, minRating));
  if (jobId && !addMode) {
    const sub = db.select({ id: applications.candidateId }).from(applications)
      .where(and(eq(applications.jobId, jobId), stageId ? eq(applications.stageId, stageId) : undefined));
    conds.push(inArray(candidates.id, sub));
  } else if (stageId) {
    conds.push(inArray(candidates.id, db.select({ id: applications.candidateId }).from(applications).where(eq(applications.stageId, stageId))));
  }
  const where = and(...conds);
  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(candidates).where(where);
  const list = await db.select({
    id: candidates.id, name: candidates.name, email: candidates.email, phone: candidates.phone, location: candidates.location,
    currentTitle: candidates.currentTitle, experienceYears: candidates.experienceYears, source: candidates.source,
    rating: candidates.rating, skills: candidates.skills, createdAt: candidates.createdAt, employeeId: candidates.employeeId,
  }).from(candidates).where(where).orderBy(desc(candidates.createdAt)).limit(PAGE).offset((page - 1) * PAGE);
  const ids = list.map((c) => c.id);
  const apps = ids.length ? await db.select({ cid: applications.candidateId, jobId: applications.jobId, stageId: applications.stageId, status: applications.status })
    .from(applications).where(inArray(applications.candidateId, ids)) : [];
  const inAddJob = new Set(apps.filter((a) => a.jobId === jobId).map((a) => a.cid));

  const filtered = !!(q || source || (jobId && !addMode) || stageId || minExp || maxExp || location || minRating);
  const params = new URLSearchParams(Object.entries({ q, source, job: jobId ? String(jobId) : "", stage: stageId ? String(stageId) : "", minExp, maxExp, location, rating: minRating ? String(minRating) : "", add: addMode ? "1" : "" }).filter(([, v]) => v));
  const pageLink = (n: number) => { const p = new URLSearchParams(params); p.set("page", String(n)); return `/hiring/candidates?${p}`; };

  const table = (
    <table className="table">
      <thead>
        <tr>{addMode && <th className="w-8"><span className="sr-only">Pick</span></th>}<th>Candidate</th><th>Experience</th><th>Source</th><th>Jobs</th><th>Added</th></tr>
      </thead>
      <tbody>
        {list.map((c) => {
          const mine = apps.filter((a) => a.cid === c.id);
          return (
            <tr key={c.id}>
              {addMode && (
                <td>{inAddJob.has(c.id) ? <span className="text-xs text-slate-400" title="Already in this job">✓</span>
                  : <input type="checkbox" name="candidateId" value={c.id} className="h-4 w-4 accent-brand-600" aria-label={`Pick ${c.name}`} />}</td>
              )}
              <td>
                <Link href={`/hiring/candidates/${c.id}`} className="group flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700">{initials(c.name)}</span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-2 font-medium text-slate-900 group-hover:text-brand-700">
                      {c.name} {c.employeeId && <span className="badge bg-emerald-50 text-emerald-700">Employee</span>}
                    </span>
                    <span className="block truncate text-xs text-slate-500">{[c.currentTitle, c.location, c.phone].filter(Boolean).join(" · ") || c.email}</span>
                    {c.skills.length > 0 && <span className="block max-w-md truncate text-xs text-slate-400">{c.skills.slice(0, 6).join(", ")}</span>}
                  </span>
                </Link>
              </td>
              <td className="whitespace-nowrap">{c.experienceYears != null ? `${c.experienceYears} yrs` : "—"}<div><StarsDisplay value={c.rating} /></div></td>
              <td>{c.source ? <span className="badge bg-sky-50 text-sky-700">{c.source}</span> : "—"}</td>
              <td className="text-xs">
                {mine.length === 0 ? <span className="text-slate-400">None</span> : mine.slice(0, 3).map((a, i) => (
                  <div key={i}>{jobs.find((j) => j.id === a.jobId)?.title}: <span className="text-slate-500">{a.status === "withdrawn" ? "Withdrew" : stages.find((s) => s.id === a.stageId)?.name}</span></div>
                ))}
              </td>
              <td className="whitespace-nowrap text-xs text-slate-500">{dateIst(c.createdAt)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );

  return (
    <div>
      <Flash error={sp.error} ok={sp.ok} />
      <PageHeader
        title={addJob ? `Add candidates to ${addJob.title}` : "Candidates"}
        back={addJob ? { href: `/hiring/jobs/${jobId}`, label: addJob.title } : undefined}
        subtitle={`${total} ${filtered ? "match" : "in the database"}`}
        actions={!addMode && <>
          <Link href="/hiring/import" className="btn-secondary">Import Excel</Link>
          <Link href="/hiring/upload" className="btn-secondary"><UploadIcon className="h-4 w-4" /> Upload CVs</Link>
          <Link href="/hiring/candidates/new" className="btn"><PlusIcon className="h-4 w-4" /> Add candidate</Link>
        </>}
      />

      <form className="card mb-4 space-y-3 p-4">
        {addMode && <><input type="hidden" name="add" value="1" /><input type="hidden" name="job" value={jobId} /></>}
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input className="input pl-9" name="q" defaultValue={q} placeholder="Search name, phone, email, skill, company, or any word in the CV…" aria-label="Search" />
        </div>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <select className="input" name="source" defaultValue={source} aria-label="Source">
            <option value="">All sources</option>
            {sources.map((s) => <option key={s.id}>{s.name}</option>)}
          </select>
          {!addMode && (
            <select className="input" name="job" defaultValue={jobId || ""} aria-label="Job">
              <option value="">Any job</option>
              {jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
            </select>
          )}
          <select className="input" name="stage" defaultValue={stageId || ""} aria-label="Stage">
            <option value="">Any stage</option>
            {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <input className="input" name="location" defaultValue={location} placeholder="Location" aria-label="Location" />
          <div className="flex items-center gap-1">
            <input className="input" name="minExp" type="number" step="0.5" min={0} defaultValue={minExp} placeholder="Min yrs" aria-label="Minimum experience" />
            <input className="input" name="maxExp" type="number" step="0.5" min={0} defaultValue={maxExp} placeholder="Max yrs" aria-label="Maximum experience" />
          </div>
          <select className="input" name="rating" defaultValue={minRating || ""} aria-label="Rating">
            <option value="">Any rating</option>
            {[5, 4, 3, 2].map((r) => <option key={r} value={r}>{r}★ and up</option>)}
          </select>
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary" type="submit">Search</button>
          {filtered && <Link className="btn-secondary" href={addMode ? `/hiring/candidates?job=${jobId}&add=1` : "/hiring/candidates"}>Clear</Link>}
        </div>
      </form>

      <div className="card overflow-x-auto">
        {list.length === 0 ? (
          <EmptyState title={filtered ? "No one matches" : "No candidates yet"}
            action={!filtered && <Link href="/hiring/upload" className="btn">Upload CVs</Link>}>
            {filtered ? "Try fewer filters or a different word." : "Upload the CVs you downloaded from Indeed, Apna or WorkIndia and they'll appear here."}
          </EmptyState>
        ) : addMode ? (
          <form action={addManyToJob.bind(null, jobId)}>
            {table}
            <div className="flex justify-end border-t border-slate-100 p-4">
              <SubmitButton pendingText="Adding…">Add ticked candidates to the job</SubmitButton>
            </div>
          </form>
        ) : table}
      </div>
      {total > PAGE && (
        <div className="mt-4 flex items-center justify-between text-sm">
          <span className="text-slate-500">Page {page} of {Math.ceil(total / PAGE)}</span>
          <div className="flex gap-2">
            {page > 1 && <Link className="btn-secondary" href={pageLink(page - 1)}>Previous</Link>}
            {page * PAGE < total && <Link className="btn-secondary" href={pageLink(page + 1)}>Next</Link>}
          </div>
        </div>
      )}
    </div>
  );
}
