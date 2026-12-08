import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { TEMPLATE_FIELDS } from "@/lib/hiring/template";
import { addSource, deleteStage, deleteTemplate, hideSource, moveStage, saveStage, saveTemplate } from "../actions";
import { getSources, getStages } from "@/lib/hiring/service";

export default async function Setup({ searchParams }: PageProps<"/hiring/setup">) {
  const sp = await searchParams;
  const stages = await getStages();
  const sources = await getSources();
  const templates = await db.select().from(schema.emailTemplates).orderBy(asc(schema.emailTemplates.id));

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="Hiring setup" subtitle="Pipeline stages, candidate sources and email templates" />
      <Flash error={sp.error} ok={sp.ok} />

      <section className="card p-5">
        <h2 className="font-semibold">Pipeline stages</h2>
        <p className="mb-4 text-sm text-slate-500">These are the columns on every job&apos;s board. Hired and Rejected are always last.</p>
        <ul className="space-y-2">
          {stages.map((s) => {
            return (
              <li key={s.id} className="flex flex-wrap items-center gap-2">
                <form action={saveStage} className="flex flex-1 gap-2">
                  <input type="hidden" name="id" value={s.id} />
                  <input name="name" defaultValue={s.name} className="input" aria-label="Stage name" />
                  <SubmitButton className="btn-secondary">Rename</SubmitButton>
                </form>
                {s.kind === "active" ? (
                  <form className="flex gap-1">
                    <SubmitButton className="btn-secondary !px-2.5" formAction={moveStage.bind(null, s.id, -1)}>↑</SubmitButton>
                    <SubmitButton className="btn-secondary !px-2.5" formAction={moveStage.bind(null, s.id, 1)}>↓</SubmitButton>
                    <SubmitButton className="btn-danger !px-2.5" formAction={deleteStage.bind(null, s.id)} confirm={`Remove the "${s.name}" stage?`}>Remove</SubmitButton>
                  </form>
                ) : <span className={`badge ${s.kind === "hired" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{s.kind === "hired" ? "Marks hired" : "Marks rejected"}</span>}
              </li>
            );
          })}
        </ul>
        <form action={saveStage} className="mt-4 flex gap-2">
          <input name="name" className="input" placeholder="New stage, e.g. Document check" aria-label="New stage" />
          <SubmitButton>Add stage</SubmitButton>
        </form>
      </section>

      <section className="card p-5">
        <h2 className="font-semibold">Candidate sources</h2>
        <p className="mb-4 text-sm text-slate-500">Portals and channels you get candidates from. Used for tagging and the &quot;which portals work best&quot; report.</p>
        <div className="flex flex-wrap gap-2">
          {sources.map((s) => (
            <form key={s.id} className="flex items-center gap-1 rounded-full border border-slate-200 bg-white py-1 pr-1 pl-3 text-sm">
              {s.name}
              <SubmitButton className="rounded-full px-2 text-slate-400 hover:bg-red-50 hover:text-red-700" formAction={hideSource.bind(null, s.id)} confirm={`Hide "${s.name}" from the list?`}>×</SubmitButton>
            </form>
          ))}
        </div>
        <form action={addSource} className="mt-4 flex gap-2">
          <input name="name" className="input" placeholder="e.g. Shine, Facebook group" aria-label="New source" />
          <SubmitButton>Add source</SubmitButton>
        </form>
      </section>

      <section id="templates" className="card scroll-mt-6 p-5">
        <h2 className="font-semibold">Email templates</h2>
        <p className="mb-4 text-sm text-slate-500">
          These words are filled in automatically: {TEMPLATE_FIELDS.map((f) => <code key={f} className="mx-0.5 rounded bg-slate-100 px-1 text-xs">{`{{${f}}}`}</code>)}
        </p>
        <div className="space-y-3">
          {[...templates, null].map((t) => (
            <details key={t?.id ?? "new"} className="rounded-lg border border-slate-200 p-3">
              <summary className="cursor-pointer font-medium">{t ? t.name : "+ New template"}</summary>
              <form action={saveTemplate} className="mt-3 space-y-3">
                {t && <input type="hidden" name="id" value={t.id} />}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div><label className="label">Name</label><input name="name" className="input" defaultValue={t?.name} required /></div>
                  <div><label className="label">Subject</label><input name="subject" className="input" defaultValue={t?.subject} required /></div>
                </div>
                <div><label className="label">Message</label><textarea name="body" className="input min-h-40" defaultValue={t?.body} required /></div>
                <div className="flex gap-2">
                  <SubmitButton>Save template</SubmitButton>
                  {t && <SubmitButton className="btn-danger" formAction={deleteTemplate.bind(null, t.id)} confirm={`Delete the "${t.name}" template?`}>Delete</SubmitButton>}
                </div>
              </form>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
