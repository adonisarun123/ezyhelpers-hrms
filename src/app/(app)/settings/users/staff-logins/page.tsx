import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { requirePermission } from "@/lib/auth";
import { grantManagerRole } from "./actions";
import { loadPlan } from "./data";
import { LoginsForm } from "./logins-form";

/** HR gives every current employee a staff login in one go. */
export default async function StaffLogins() {
  await requirePermission("users");
  const plan = await loadPlan();
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="Staff logins" back={{ href: "/settings/users", label: "Users and roles" }}
        subtitle="Give employees their own login. With it they see their profile, apply for leave and see remarks, download payslips and change their password. They cannot change their details." />

      <div className="rounded-lg border border-brand-100 bg-brand-50 p-4 text-sm text-brand-900">
        Leave requests go to HR and to the person&apos;s manager. The manager is whoever is set as <b>Reports to</b> on the employee&apos;s profile (Work tab).
        People with others reporting to them get the Manager role, so they can approve from <b>My team</b>.
      </div>

      {plan.needManager.length > 0 && (
        <section className="card flex flex-wrap items-center justify-between gap-3 p-5">
          <div className="text-sm">
            <div className="font-semibold">{plan.needManager.length} {plan.needManager.length === 1 ? "person has" : "people have"} a team but no Manager role</div>
            <div className="text-slate-600">{plan.needManager.map((m) => `${m.name} (${m.reports})`).join(", ")}. Without it they cannot approve their team&apos;s leave.</div>
          </div>
          <form action={grantManagerRole}><SubmitButton className="btn-secondary" pendingText="Saving…">Give them the Manager role</SubmitButton></form>
        </section>
      )}

      <LoginsForm people={plan.create} />

      {(plan.noEmail.length > 0 || plan.emailTaken.length > 0) && (
        <section className="card space-y-3 p-5 text-sm">
          <h2 className="font-semibold">Can&apos;t make a login yet</h2>
          {plan.noEmail.length > 0 && (
            <div>
              <p className="text-slate-600">No email on their profile. Add one, then come back:</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {plan.noEmail.map((e) => <li key={e.id}><Link className="badge bg-slate-100 text-slate-700 hover:bg-slate-200" href={`/employees/${e.id}`}>{e.name}</Link></li>)}
              </ul>
            </div>
          )}
          {plan.emailTaken.length > 0 && (
            <div>
              <p className="text-slate-600">Their email is already used by another login. Fix the email on their profile, or link that login to them under Users and roles:</p>
              <ul className="mt-2 space-y-1">
                {plan.emailTaken.map((e) => <li key={e.id}><Link className="text-brand-700 hover:underline" href={`/employees/${e.id}`}>{e.name}</Link> <span className="text-slate-500">({e.email})</span></li>)}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
