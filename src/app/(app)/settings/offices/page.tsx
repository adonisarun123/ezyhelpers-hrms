import { asc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { SubmitButton } from "@/components/submit-button";
import { requirePermission } from "@/lib/auth";
import { deletePtSlab, savePtSlab, saveOffice } from "../actions";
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
  const slabs = await db.select().from(schema.ptSlabs).orderBy(asc(schema.ptSlabs.state), asc(schema.ptSlabs.fromGross));
  const settings = await db.query.statutorySettings.findFirst();
  const key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  const officeStates = [...new Map(offices.filter((o) => o.state?.trim()).map((o) => [key(o.state!), o.state!.trim()])).values()];
  const slabStates = [...new Map(slabs.map((r) => [key(r.state), r.state])).values()];
  const states = [...new Map([...officeStates, ...slabStates].map((s) => [key(s), s])).values()];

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
            an office its own holidays. The state decides which Professional Tax slabs apply (see below).
          </p>
        </div>
        <form action={saveOffice.bind(null, null)} className="space-y-3">
          <OfficeFields />
          <SubmitButton pendingText="Saving…">Add office</SubmitButton>
        </form>
      </section>

      <section id="pt" className="card space-y-4 p-5">
        <div>
          <h2 className="font-semibold">Professional Tax by state</h2>
          <p className="max-w-prose text-sm text-slate-500">
            Each person pays the PT of their office&apos;s state. Enter each state&apos;s slabs from its PT schedule: the slab
            with the highest &ldquo;from&rdquo; amount at or below the month&apos;s gross applies. A state that has no PT needs
            one slab from ₹0 at ₹0. A state with no slabs here uses the rates under Statutory rates
            {settings?.ptThreshold != null && <> (₹{settings.ptMonthly} a month from ₹{settings.ptThreshold.toLocaleString("en-IN")})</>}.
            Check every slab with your CA; rates change.
          </p>
        </div>
        {states.length === 0 && <p className="text-sm text-slate-500">Add a state to an office first.</p>}
        {states.map((st) => {
          const rows = slabs.filter((r) => key(r.state) === key(st));
          return (
            <div key={st} className="rounded-lg border border-slate-200">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2">
                <span className="font-medium">{st}</span>
                <span className="text-xs text-slate-500">
                  {rows.length ? `${rows.length} slab${rows.length === 1 ? "" : "s"}` : /karnataka/i.test(st) ? "Uses Statutory rates" : "No slabs yet, so Statutory rates are used"}
                </span>
              </div>
              {rows.length > 0 && (
                <table className="table">
                  <thead><tr><th>Monthly gross from</th><th className="text-right">PT a month</th><th className="text-right">PT in February</th><th></th></tr></thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.id}>
                        <td>₹{r.fromGross.toLocaleString("en-IN")}</td>
                        <td className="text-right">₹{r.monthly}</td>
                        <td className="text-right">₹{r.february}</td>
                        <td className="text-right">
                          <form action={deletePtSlab.bind(null, r.id)}><button className="text-sm text-red-700 hover:underline" type="submit">Remove</button></form>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <form action={savePtSlab} className="flex flex-wrap items-end gap-2 px-4 py-3">
                <input type="hidden" name="state" value={st} />
                <div><label className="label" htmlFor={`from-${st}`}>From gross ₹</label><input className="input w-32" id={`from-${st}`} name="fromGross" type="number" min={0} required placeholder="0" /></div>
                <div><label className="label" htmlFor={`m-${st}`}>PT a month ₹</label><input className="input w-28" id={`m-${st}`} name="monthly" type="number" min={0} max={2500} required placeholder="0" /></div>
                <div><label className="label" htmlFor={`f-${st}`}>February ₹</label><input className="input w-28" id={`f-${st}`} name="february" type="number" min={0} max={2500} placeholder="Same" /></div>
                <button className="btn-secondary" type="submit">Add slab</button>
              </form>
            </div>
          );
        })}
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
