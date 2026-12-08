import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { SubmitButton } from "@/components/submit-button";
import { applyAction } from "../actions";

export default async function CareerJob({ params, searchParams }: PageProps<"/careers/[id]">) {
  const id = Number((await params).id);
  const sp = await searchParams;
  const [job] = Number.isFinite(id) ? await db.select().from(schema.jobOpenings)
    .where(and(eq(schema.jobOpenings.id, id), eq(schema.jobOpenings.status, "open"), eq(schema.jobOpenings.publicApply, true))) : [];
  if (!job) notFound();
  const salary = job.salaryMin || job.salaryMax
    ? `₹${(job.salaryMin ?? job.salaryMax)!.toLocaleString("en-IN")}${job.salaryMax && job.salaryMin ? `–₹${job.salaryMax.toLocaleString("en-IN")}` : ""} a month` : null;
  const exp = job.experienceMin != null || job.experienceMax != null
    ? `${job.experienceMin ?? 0}${job.experienceMax != null ? `–${job.experienceMax}` : "+"} years experience` : null;

  if (sp.applied) {
    return (
      <div className="card p-8 text-center">
        <h1 className="text-xl font-semibold">Thank you for applying</h1>
        <p className="mt-2 text-slate-600">We have received your application for {job.title}. Our team will call you if your profile is a match.</p>
        <Link href="/careers" className="btn-secondary mt-5">See other openings</Link>
      </div>
    );
  }
  return (
    <div className="space-y-6">
      <div>
        <Link href="/careers" className="text-sm text-slate-500 hover:text-brand-700">← All openings</Link>
        <h1 className="mt-1 text-2xl font-semibold">{job.title}</h1>
        <p className="text-slate-500">{[job.location, job.employmentType, exp, salary].filter(Boolean).join(" · ")}</p>
      </div>
      {job.description && <div className="card whitespace-pre-line p-5 text-slate-700">{job.description}</div>}
      {job.skills.length > 0 && <div className="flex flex-wrap gap-1.5">{job.skills.map((s) => <span key={s} className="badge bg-slate-100 text-slate-700">{s}</span>)}</div>}
      <section id="apply" className="card scroll-mt-6 p-5">
        <h2 className="mb-4 text-lg font-semibold">Apply</h2>
        <Flash error={sp.error} />
        <form action={applyAction.bind(null, id)} className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><label className="label" htmlFor="name">Full name *</label><input id="name" name="name" className="input" required maxLength={80} autoComplete="name" /></div>
          <div><label className="label" htmlFor="phone">Mobile number *</label><input id="phone" name="phone" className="input" required inputMode="tel" autoComplete="tel" /></div>
          <div><label className="label" htmlFor="email">Email</label><input id="email" name="email" type="email" className="input" autoComplete="email" /></div>
          <div><label className="label" htmlFor="location">Where do you live?</label><input id="location" name="location" className="input" /></div>
          <div><label className="label" htmlFor="experience">Years of experience</label><input id="experience" name="experience" type="number" min={0} step="0.5" className="input" /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="cv">CV (PDF or Word, optional)</label>
            <input id="cv" name="cv" type="file" accept=".pdf,.doc,.docx" className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-brand-700" /></div>
          <div className="hidden" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
          <div className="sm:col-span-2"><SubmitButton pendingText="Sending…">Submit application</SubmitButton></div>
        </form>
      </section>
    </div>
  );
}
