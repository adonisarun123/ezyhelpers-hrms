import Link from "next/link";
import { and, desc, eq, inArray } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { suggestEmpCode } from "@/lib/hiring/service";
import { convertToEmployee } from "../../../actions";

export default async function Hire({ params, searchParams }: PageProps<"/hiring/candidates/[id]/hire">) {
  const id = Number((await params).id);
  const sp = await searchParams;
  const [c] = await db.select().from(schema.candidates).where(eq(schema.candidates.id, id));
  if (!c) notFound();
  if (c.employeeId) redirect(`/employees/${c.employeeId}`);
  const apps = await db.select({ app: schema.applications, job: schema.jobOpenings }).from(schema.applications)
    .innerJoin(schema.jobOpenings, eq(schema.applications.jobId, schema.jobOpenings.id))
    .where(eq(schema.applications.candidateId, id)).orderBy(desc(schema.applications.closedAt));
  const hired = apps.find((a) => a.app.status === "hired") ?? apps[0];
  const [offer] = apps.length ? await db.select().from(schema.offers)
    .where(and(inArray(schema.offers.applicationId, apps.map((a) => a.app.id)), eq(schema.offers.status, "accepted")))
    .orderBy(desc(schema.offers.createdAt)).limit(1) : [];
  const code = await suggestEmpCode();
  const docs = await db.select({ name: schema.candidateDocuments.name, receivedAt: schema.candidateDocuments.receivedAt })
    .from(schema.candidateDocuments).where(eq(schema.candidateDocuments.candidateId, id));
  const missing = docs.filter((d) => !d.receivedAt).map((d) => d.name);

  return (
    <div className="max-w-2xl">
      <PageHeader title={`Add ${c.name} as an employee`} back={{ href: `/hiring/candidates/${id}`, label: c.name }}
        subtitle="Check these details. Salary, bank and statutory details are added on the employee page next." />
      <Flash error={sp.error} />
      {docs.length === 0 ? (
        <p className="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
          No joining documents tracked yet. <Link href={`/hiring/candidates/${id}#documents`} className="font-medium text-brand-700 underline">Start the checklist</Link> to collect Aadhaar, PAN and bank details first.
        </p>
      ) : missing.length > 0 && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-medium">{missing.length} joining document{missing.length === 1 ? " is" : "s are"} still missing:</p>
          <p className="mt-1">{missing.join(", ")}</p>
          <p className="mt-1">You can still add them as an employee and collect these later. <Link href={`/hiring/candidates/${id}#documents`} className="font-medium underline">Open the checklist</Link></p>
        </div>
      )}
      <form action={convertToEmployee.bind(null, id)} className="card grid gap-4 p-5 sm:grid-cols-2">
        <div><label className="label" htmlFor="empCode">Employee code *</label><input id="empCode" name="empCode" className="input" defaultValue={code} required /></div>
        <div><label className="label" htmlFor="name">Name *</label><input id="name" name="name" className="input" defaultValue={c.name} required /></div>
        <div><label className="label" htmlFor="phone">Mobile</label><input id="phone" name="phone" className="input" defaultValue={c.phone ?? ""} /></div>
        <div><label className="label" htmlFor="email">Email</label><input id="email" name="email" type="email" className="input" defaultValue={c.email ?? ""} /></div>
        <div><label className="label" htmlFor="designation">Designation</label><input id="designation" name="designation" className="input" defaultValue={offer?.designation ?? hired?.job.title ?? ""} /></div>
        <div><label className="label" htmlFor="department">Department</label><input id="department" name="department" className="input" defaultValue={hired?.job.department ?? ""} /></div>
        <div><label className="label" htmlFor="category">Staff type</label>
          <select id="category" name="category" className="input" defaultValue={hired?.job.category ?? "office_staff"}>
            <option value="office_staff">Office staff</option><option value="field_helper">Field helper</option>
          </select></div>
        <div><label className="label" htmlFor="payrollStatus">Payroll</label>
          <select id="payrollStatus" name="payrollStatus" className="input" defaultValue="on_payroll">
            <option value="on_payroll">On payroll</option><option value="off_payroll">Not on payroll</option>
          </select></div>
        <div><label className="label" htmlFor="dateOfJoining">Date of joining</label><input id="dateOfJoining" name="dateOfJoining" type="date" className="input" defaultValue={offer?.joiningDate ?? ""} /></div>
        <div className="flex items-end justify-end sm:col-span-2"><SubmitButton pendingText="Creating…">Create employee</SubmitButton></div>
      </form>
    </div>
  );
}
