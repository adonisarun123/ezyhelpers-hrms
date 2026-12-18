import { asc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { SubmitButton } from "@/components/submit-button";
import { requirePermission } from "@/lib/auth";
import { saveOffice } from "../actions";
import { SettingsNav } from "../nav";

function OfficeFields({ o }: { o?: typeof schema.offices.$inferSelect }) {
  const k = o ? `_${o.id}` : "";
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      <div>
        <label className="label" htmlFor={`name${k}`}>Office name</label>
        <input className="input" id={`name${k}`} name="name" required defaultValue={o?.name} placeholder="e.g. Bengaluru head office" />
      </div>
      <div>
        <label className="label" htmlFor={`city${k}`}>City</label>
        <input className="input" id={`city${k}`} name="city" defaultValue={o?.city ?? ""} placeholder="e.g. Chennai" />
      </div>
      <div>
        <label className="label" htmlFor={`state${k}`}>State</label>
        <input className="input" id={`state${k}`} name="state" defaultValue={o?.state ?? ""} placeholder="e.g. Tamil Nadu" list="indian-states" />
      </div>
      <div>
        <label className="label" htmlFor={`address${k}`}>Address</label>
        <input className="input" id={`address${k}`} name="address" defaultValue={o?.address ?? ""} />
      </div>
    </div>
  );
}

const STATES = ["Andhra Pradesh", "Assam", "Bihar", "Chhattisgarh", "Delhi", "Goa", "Gujarat", "Haryana", "Jharkhand", "Karnataka", "Kerala",
  "Madhya Pradesh", "Maharashtra", "Odisha", "Punjab", "Rajasthan", "Tamil Nadu", "Telangana", "Uttar Pradesh", "Uttarakhand", "West Bengal"];

export default async function Offices({ searchParams }: PageProps<"/settings/offices">) {
  await requirePermission("settings");
  const { error, ok } = await searchParams;
  const offices = await db.select().from(schema.offices).orderBy(asc(schema.offices.name));
  const counts = new Map((await db
    .select({ id: schema.employees.officeId, n: sql<number>`count(*)::int` })
    .from(schema.employees).where(eq(schema.employees.status, "active")).groupBy(schema.employees.officeId))
    .map((r) => [r.id, r.n]));
  const unassigned = counts.get(null) ?? 0;

  return (
    <div className="space-y-6">
      <SettingsNav active="/settings/offices" />
      <Flash error={error} ok={ok} />
      <datalist id="indian-states">{STATES.map((s) => <option key={s} value={s} />)}</datalist>

      <section className="card space-y-4 p-5">
        <div>
          <h2 className="font-semibold">Add an office</h2>
          <p className="max-w-prose text-sm text-slate-500">
            Put each employee in an office to filter the dashboard and employee list by office, and to give
            an office its own holidays. The state is used to flag staff whose Professional Tax may differ from Karnataka&apos;s.
          </p>
        </div>
        <form action={saveOffice.bind(null, null)} className="space-y-3">
          <OfficeFields />
          <SubmitButton pendingText="Saving…">Add office</SubmitButton>
        </form>
      </section>

      {offices.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">Your offices</h2>
          {unassigned > 0 && (
            <p className="text-sm text-amber-800">{unassigned} working employee{unassigned === 1 ? " has" : "s have"} no office yet. Set it on each person&apos;s Work status tab.</p>
          )}
          {offices.map((o) => (
            <details key={o.id} className="card group p-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4">
                <span>
                  <span className="font-medium text-slate-900">{o.name}</span>
                  <span className="ml-2 text-sm text-slate-500">{[o.city, o.state].filter(Boolean).join(", ")}</span>
                  {!o.active && <span className="badge ml-2 bg-slate-100 text-slate-600">Closed</span>}
                </span>
                <span className="text-sm text-slate-600">
                  {counts.get(o.id) ?? 0} working here <span className="ml-3 text-brand-700 group-open:hidden">Edit</span>
                </span>
              </summary>
              <form action={saveOffice.bind(null, o.id)} className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                <OfficeFields o={o} />
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="active" defaultChecked={o.active} className="h-4 w-4 accent-brand-600" />
                  Office is open (closed offices are hidden when picking an office)
                </label>
                <SubmitButton className="btn-secondary" pendingText="Saving…">Save changes</SubmitButton>
              </form>
            </details>
          ))}
        </section>
      )}
    </div>
  );
}
