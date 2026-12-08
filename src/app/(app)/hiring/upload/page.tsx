import { desc, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import { CvUploader } from "@/components/hiring/cv-uploader";
import { PageHeader } from "@/components/page-header";
import { getSources } from "@/lib/hiring/service";
import { one } from "../fmt";

export default async function Upload({ searchParams }: PageProps<"/hiring/upload">) {
  const sp = await searchParams;
  const jobs = await db.select({ id: schema.jobOpenings.id, title: schema.jobOpenings.title }).from(schema.jobOpenings)
    .where(ne(schema.jobOpenings.status, "closed")).orderBy(desc(schema.jobOpenings.createdAt));
  const sources = (await getSources()).map((s) => s.name);
  const job = Number(one(sp.job)) || undefined;
  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Upload CVs"
        back={job ? { href: `/hiring/jobs/${job}`, label: "Back to job" } : { href: "/hiring/candidates", label: "Candidates" }}
        subtitle="Download CVs from Indeed, Apna, WorkIndia or any portal, then drop them all here."
      />
      <ol className="mb-5 grid gap-3 text-sm text-slate-600 sm:grid-cols-3">
        <li className="card p-3"><b className="text-slate-800">1.</b> Pick the portal and the job.</li>
        <li className="card p-3"><b className="text-slate-800">2.</b> Drop the CV files. Each one is read and the name, phone, email, experience and skills are filled in.</li>
        <li className="card p-3"><b className="text-slate-800">3.</b> If someone is already in the system (same phone or email), their profile is updated instead of making a copy.</li>
      </ol>
      <CvUploader jobs={jobs} sources={sources} defaultJob={job} defaultSource={one(sp.source) || undefined} />
      <p className="mt-4 text-xs text-slate-500">Reading CVs is automatic and can miss things, especially for scanned or photo CVs. Open a candidate to check and correct their details.</p>
    </div>
  );
}
