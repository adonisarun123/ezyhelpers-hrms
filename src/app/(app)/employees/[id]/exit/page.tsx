import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { PageHeader } from "@/components/page-header";
import { Flash } from "@/components/flash";
import { SubmitButton } from "@/components/submit-button";
import { requirePermission } from "@/lib/auth";
import { todayIst } from "@/lib/dates";
import { EXIT_REASONS } from "@/lib/employee-schema";
import { recordExit } from "../../actions";
import Link from "next/link";

const HELP: Record<keyof typeof EXIT_REASONS, string> = {
  resigned: "They gave notice and are leaving on their own.",
  absconding: "They stopped coming without notice and can't be reached.",
  terminated: "The company ended their employment.",
  retired: "They reached retirement age.",
  contract_end: "Their fixed-term contract or internship finished.",
  other: "Anything else. Add a note below.",
};

export default async function RecordExit({ params, searchParams }: PageProps<"/employees/[id]/exit">) {
  await requirePermission("employees");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const { error } = await searchParams;
  const e = await db.query.employees.findFirst({ where: eq(schema.employees.id, id) });
  if (!e) notFound();
  if (e.status === "exited") redirect(`/employees/${id}`);
  const [login, reports] = await Promise.all([
    db.query.users.findFirst({ where: eq(schema.users.employeeId, id) }),
    db.select({ name: schema.employees.name }).from(schema.employees).where(eq(schema.employees.reportingManagerId, id)),
  ]);

  return (
    <div className="max-w-3xl">
      <PageHeader back={{ href: `/employees/${id}`, label: e.name }} title={`Record that ${e.name} has left`}
        subtitle="They move to the Have left list. Their records, payslips and attendance are kept." />
      <Flash error={error} />
      <form action={recordExit.bind(null, id)} className="card space-y-6 p-5">
        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-slate-800">Why are they leaving?</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {Object.entries(EXIT_REASONS).map(([k, label]) => (
              <label key={k} className="flex cursor-pointer gap-3 rounded-lg border border-slate-200 p-3 text-sm has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-brand-200">
                <input type="radio" name="exitReason" value={k} required className="mt-0.5 accent-brand-600" />
                <span>
                  <span className="block font-medium text-slate-900">{label}</span>
                  <span className="block text-slate-500">{HELP[k as keyof typeof HELP]}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="dateOfExit">Last working day</label>
            <input className="input" id="dateOfExit" name="dateOfExit" type="date" required defaultValue={todayIst()} />
            <p className="mt-1 text-xs text-slate-500">Payroll pays up to this day. Days after it count as not employed.</p>
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="exitNote">Notes</label>
            <textarea className="input min-h-20" id="exitNote" name="exitNote"
              placeholder="e.g. Resignation letter received on 2 Dec; laptop returned; not eligible for rehire" />
          </div>
        </div>

        <div className="space-y-3 rounded-lg bg-slate-50 p-4 text-sm">
          <label className="flex items-start gap-3">
            <input type="checkbox" name="holdFinalPay" className="mt-0.5 h-4 w-4 accent-brand-600" />
            <span>
              <span className="block font-medium">Hold their final salary</span>
              <span className="block text-slate-500">Leaves them out of payroll until you release it, for example until they return company property or after absconding.</span>
            </span>
          </label>
          {login && (
            <label className="flex items-start gap-3">
              <input type="checkbox" name="disableLogin" defaultChecked className="mt-0.5 h-4 w-4 accent-brand-600" />
              <span>
                <span className="block font-medium">Turn off their login ({login.email})</span>
                <span className="block text-slate-500">They will no longer be able to sign in.</span>
              </span>
            </label>
          )}
          {reports.length > 0 && (
            <p className="text-amber-800">
              {reports.map((r) => r.name).join(", ")} report{reports.length === 1 ? "s" : ""} to {e.name}. Their manager will be cleared; pick a new one on their profiles.
            </p>
          )}
        </div>

        <div className="flex gap-3 border-t border-slate-100 pt-4">
          <SubmitButton className="btn bg-red-700! hover:bg-red-800!" pendingText="Saving…">Mark as left</SubmitButton>
          <Link href={`/employees/${id}`} className="btn-secondary">Cancel</Link>
        </div>
      </form>
    </div>
  );
}
