import { desc, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { CandidateFields } from "@/components/hiring/candidate-fields";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { getSources } from "@/lib/hiring/service";
import { createCandidate } from "../../actions";
import { one } from "../../fmt";

export default async function NewCandidate({ searchParams }: PageProps<"/hiring/candidates/new">) {
  const sp = await searchParams;
  const jobs = await db.select({ id: schema.jobOpenings.id, title: schema.jobOpenings.title }).from(schema.jobOpenings)
    .where(ne(schema.jobOpenings.status, "closed")).orderBy(desc(schema.jobOpenings.createdAt));
  const sources = await getSources();
  const job = one(sp.job);
  return (
    <div className="max-w-3xl">
      <PageHeader title="Add a candidate" back={{ href: job ? `/hiring/jobs/${job}` : "/hiring/candidates", label: "Back" }}
        subtitle="For walk-ins, referrals or phone enquiries. To add many CVs at once, use Upload CVs." />
      <Flash error={sp.error} />
      <form action={createCandidate} className="card space-y-5 p-5">
        <CandidateFields sources={sources.map((s) => s.name)} />
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="jobId">Add to job</label>
            <select id="jobId" name="jobId" className="input" defaultValue={job}>
              <option value="">No job for now</option>
              {jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="cv">CV (optional)</label>
            <input id="cv" name="cv" type="file" accept=".pdf,.doc,.docx,.txt,.rtf" className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-brand-700" />
          </div>
        </div>
        <div className="flex justify-end"><SubmitButton pendingText="Saving…">Add candidate</SubmitButton></div>
      </form>
    </div>
  );
}
