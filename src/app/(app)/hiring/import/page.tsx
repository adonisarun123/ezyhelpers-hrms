import { desc, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApplicantImportForm } from "@/components/hiring/applicant-import-form";
import { PageHeader } from "@/components/page-header";
import { getSources } from "@/lib/hiring/service";

export default async function ImportApplicants() {
  const jobs = await db.select({ id: schema.jobOpenings.id, title: schema.jobOpenings.title }).from(schema.jobOpenings)
    .where(ne(schema.jobOpenings.status, "closed")).orderBy(desc(schema.jobOpenings.createdAt));
  const sources = (await getSources()).map((s) => s.name);
  return (
    <div className="max-w-3xl">
      <PageHeader title="Import an applicant list" back={{ href: "/hiring/candidates", label: "Candidates" }}
        subtitle="If a portal lets you download applicants as an Excel or CSV sheet, import it here." />
      <div className="card mb-4 p-4 text-sm text-slate-600">
        The sheet needs a heading row. Columns are matched by name: <b>Name</b> (or First/Last name), <b>Mobile</b> or <b>Phone</b>, <b>Email</b>,
        and optionally City, Experience, Current title, Company, Skills, Current/Expected salary and Notice period. Other columns are ignored.
        Each row needs a mobile number or an email so duplicates can be spotted.
      </div>
      <ApplicantImportForm jobs={jobs} sources={sources} />
    </div>
  );
}
