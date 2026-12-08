import { Flash } from "@/components/flash";
import { JobForm } from "@/components/hiring/job-form";
import { PageHeader } from "@/components/page-header";
import { createJob } from "../../actions";

export default async function NewJob({ searchParams }: PageProps<"/hiring/jobs/new">) {
  const sp = await searchParams;
  return (
    <div className="max-w-3xl">
      <PageHeader title="New job opening" back={{ href: "/hiring", label: "Jobs" }} />
      <Flash error={sp.error} />
      <JobForm action={createJob} submit="Create job" />
    </div>
  );
}
