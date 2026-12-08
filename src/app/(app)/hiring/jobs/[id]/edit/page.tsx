import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { JobForm } from "@/components/hiring/job-form";
import { PageHeader } from "@/components/page-header";
import { updateJob } from "../../../actions";

export default async function EditJob({ params, searchParams }: PageProps<"/hiring/jobs/[id]/edit">) {
  const id = Number((await params).id);
  const sp = await searchParams;
  const [job] = await db.select().from(schema.jobOpenings).where(eq(schema.jobOpenings.id, id));
  if (!job) notFound();
  return (
    <div className="max-w-3xl">
      <PageHeader title={`Edit ${job.title}`} back={{ href: `/hiring/jobs/${id}`, label: job.title }} />
      <Flash error={sp.error} />
      <JobForm job={job} action={updateJob.bind(null, id)} submit="Save job" />
    </div>
  );
}
