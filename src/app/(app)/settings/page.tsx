import Link from "next/link";
import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { requirePermission } from "@/lib/auth";
import { DEFAULT_ESI, DEFAULT_PF, DEFAULT_PF_NEW_CEILING, DEFAULT_PT, pfCeilingFor } from "@/lib/payroll/rules";
import { todayIst } from "@/lib/dates";
import { getStatutorySettings, missingRates } from "@/lib/settings";
import { fillDraftRates, openTaxYear, saveEmployer, saveRates } from "./actions";
import { SettingsNav } from "./nav";
import { SubmitButton } from "@/components/submit-button";

function Num({ name, label, value, hint, step = "any", suffix }: {
  name: string; label: string; value: number | null; hint: number; step?: string; suffix: string;
}) {
  return (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <div className="flex items-center gap-2">
        <input className="input" id={name} name={name} type="number" step={step} min={0}
          defaultValue={value ?? ""} placeholder={`Suggested: ${hint}`} />
        <span className="w-6 text-sm text-slate-500">{suffix}</span>
      </div>
    </div>
  );
}

export default async function Settings({ searchParams }: PageProps<"/settings">) {
  await requirePermission("settings");
  const { error, ok } = await searchParams;
  const s = await getStatutorySettings();
  const missing = missingRates(s);
  const years = await db.select().from(schema.taxYears).orderBy(asc(schema.taxYears.fyStart));
  const now = new Date();
  const currentFy = now.getUTCMonth() + 1 >= 4 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const fyLabel = (y: number) => `FY ${y}-${String(y + 1).slice(2)}`;

  return (
    <div className="space-y-6">
      <SettingsNav active="/settings" />
      <Flash error={error} ok={ok} />

      {missing.length > 0 ? (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Payroll cannot run until every rate is filled in. Empty: {missing.join(", ")}. The grey
          suggestions are drafts based on the published rules; enter the values your CA confirms, or
          fill the empty fields with the suggestions and have them checked.
          <form action={fillDraftRates} className="mt-2">
            <button className="btn-secondary" type="submit">Fill empty fields with suggestions</button>
          </form>
        </div>
      ) : !s.verifiedBy ? (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          These rates have not been marked as verified by a chartered accountant.
        </div>
      ) : (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Verified by {s.verifiedBy}{s.verifiedOn ? ` on ${s.verifiedOn}` : ""}.
        </div>
      )}

      <form action={saveRates} className="space-y-6">
        <section className="card space-y-4 p-5">
          <h2 className="font-semibold">Provident Fund (EPF)</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <Num name="pfEmployeePct" label="Employee contribution" value={s.pfEmployeePct} hint={DEFAULT_PF.employeeRate * 100} suffix="%" />
            <Num name="pfEmployerPct" label="Employer contribution (total)" value={s.pfEmployerPct} hint={DEFAULT_PF.employerRate * 100} suffix="%" />
            <Num name="pfEpsPct" label="Of which pension (EPS)" value={s.pfEpsPct} hint={DEFAULT_PF.epsRate * 100} suffix="%" />
            <Num name="pfWageCeiling" label="Wage ceiling per month (before the change)" value={s.pfWageCeiling} hint={DEFAULT_PF.wageCeiling} step="1" suffix="₹" />
            <Num name="pfEdliPct" label="EDLI (employer)" value={s.pfEdliPct} hint={DEFAULT_PF.edliRate * 100} suffix="%" />
            <Num name="pfAdminPct" label="Admin charges (employer)" value={s.pfAdminPct} hint={DEFAULT_PF.adminRate * 100} suffix="%" />
            <Num name="pfEpsAgeLimit" label="EPS stops at age" value={s.pfEpsAgeLimit} hint={DEFAULT_PF.epsAgeLimit} step="1" suffix="yrs" />
          </div>
          <div className="rounded-lg border border-brand-100 bg-brand-50/60 p-4">
            <h3 className="text-sm font-semibold text-slate-900">Raised wage ceiling</h3>
            <p className="mt-1 max-w-prose text-sm text-slate-600">
              PF is 12% of Basic up to the ceiling. With ₹15,000 that is at most ₹1,800 a month; with ₹25,000 it is at most ₹3,000.
              The ceiling was reported raised to ₹25,000 from 17 September 2026. Payroll uses the new ceiling for the whole month it starts in.
            </p>
            <div className="mt-3 grid gap-4 sm:grid-cols-3">
              <Num name="pfNewWageCeiling" label="New wage ceiling per month" value={s.pfNewWageCeiling} hint={DEFAULT_PF_NEW_CEILING.wageCeiling} step="1" suffix="₹" />
              <div>
                <label className="label" htmlFor="pfNewCeilingFrom">Starts on</label>
                <input className="input" id="pfNewCeilingFrom" name="pfNewCeilingFrom" type="date" defaultValue={s.pfNewCeilingFrom ?? ""} />
                <p className="mt-1 text-xs text-slate-500">Suggested: {DEFAULT_PF_NEW_CEILING.from.split("-").reverse().join("-")}</p>
              </div>
              {s.pfWageCeiling !== null && (() => {
                const [y, m] = todayIst().split("-").map(Number);
                const now = pfCeilingFor({ pfWageCeiling: s.pfWageCeiling, pfNewWageCeiling: s.pfNewWageCeiling, pfNewCeilingFrom: s.pfNewCeilingFrom }, y, m);
                return (
                  <div className="self-end text-sm text-slate-700">
                    This month: ceiling <strong>₹{now.toLocaleString("en-IN")}</strong>, so PF is at most <strong>₹{Math.round(now * (s.pfEmployeePct ?? 12) / 100).toLocaleString("en-IN")}</strong>.
                  </div>
                );
              })()}
            </div>
          </div>
        </section>

        <section className="card space-y-4 p-5">
          <h2 className="font-semibold">Employees&apos; State Insurance (ESI)</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <Num name="esiWageLimit" label="Applies when monthly gross is at most" value={s.esiWageLimit} hint={DEFAULT_ESI.wageLimit} step="1" suffix="₹" />
            <Num name="esiEmployeePct" label="Employee contribution" value={s.esiEmployeePct} hint={DEFAULT_ESI.employeeRate * 100} suffix="%" />
            <Num name="esiEmployerPct" label="Employer contribution" value={s.esiEmployerPct} hint={DEFAULT_ESI.employerRate * 100} suffix="%" />
          </div>
        </section>

        <section className="card space-y-4 p-5">
          <h2 className="font-semibold">Professional Tax (Karnataka)</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <Num name="ptThreshold" label="Applies when monthly gross is at least" value={s.ptThreshold} hint={DEFAULT_PT.threshold} step="1" suffix="₹" />
            <Num name="ptMonthly" label="Amount per month" value={s.ptMonthly} hint={DEFAULT_PT.monthly} step="1" suffix="₹" />
            <Num name="ptFebruary" label="Amount in February" value={s.ptFebruary} hint={DEFAULT_PT.february} step="1" suffix="₹" />
          </div>
        </section>

        <section className="card space-y-4 p-5">
          <h2 className="font-semibold">Verification</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="label" htmlFor="verifiedBy">Checked by (CA name)</label>
              <input className="input" id="verifiedBy" name="verifiedBy" defaultValue={s.verifiedBy ?? ""} />
            </div>
            <div>
              <label className="label" htmlFor="verifiedOn">Checked on</label>
              <input className="input" id="verifiedOn" name="verifiedOn" type="date" defaultValue={s.verifiedOn ?? ""} />
            </div>
          </div>
        </section>

        <SubmitButton pendingText="Saving…">Save rates</SubmitButton>
      </form>

      <section className="card space-y-4 p-5">
        <div>
          <h2 className="font-semibold">Income tax (TDS, new regime)</h2>
          <p className="text-sm text-slate-500">Slabs, standard deduction and rebate for each financial year. Payroll needs the year it is paying.</p>
        </div>
        {years.length === 0 ? (
          <p className="text-sm text-slate-500">No financial years set up yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {years.map((y) => (
              <li key={y.fyStart} className="flex items-center justify-between py-2">
                <span>{fyLabel(y.fyStart)} · {y.slabs.length} slabs · standard deduction ₹{y.standardDeduction.toLocaleString("en-IN")}{y.oldRegime ? " · old regime set" : ""}</span>
                <Link className="text-brand-700 hover:underline" href={`/settings/tax/${y.fyStart}`}>Edit</Link>
              </li>
            ))}
          </ul>
        )}
        <form action={openTaxYear} className="flex flex-wrap items-end gap-2">
          <div>
            <label className="label" htmlFor="fy">Add or edit a year</label>
            <select className="input" id="fy" name="fy" defaultValue={currentFy}>
              {[currentFy - 1, currentFy, currentFy + 1].map((y) => <option key={y} value={y}>{fyLabel(y)}</option>)}
            </select>
          </div>
          <button className="btn-secondary" type="submit">Open</button>
        </form>
      </section>

      <form action={saveEmployer} className="card space-y-4 p-5">
        <div>
          <h2 className="font-semibold">Employer details</h2>
          <p className="text-sm text-slate-500">Printed on Form 16 and the 24Q working sheet.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {([
            ["employerName", "Company name", s.employerName, ""],
            ["employerTan", "TAN", s.employerTan, "BLRE12345A"],
            ["employerPan", "Company PAN", s.employerPan, "ABCDE1234F"],
            ["responsiblePerson", "Person signing Form 16", s.responsiblePerson, ""],
            ["responsibleDesignation", "Their designation", s.responsibleDesignation, "e.g. Director"],
          ] as const).map(([n, l, v, ph]) => (
            <div key={n}>
              <label className="label" htmlFor={n}>{l}</label>
              <input className={`input ${n === "employerTan" || n === "employerPan" ? "uppercase" : ""}`} id={n} name={n} defaultValue={v ?? ""} placeholder={ph} />
            </div>
          ))}
          <div className="sm:col-span-2">
            <label className="label" htmlFor="employerAddress">Company address</label>
            <textarea className="input min-h-16" id="employerAddress" name="employerAddress" defaultValue={s.employerAddress ?? ""} />
          </div>
        </div>
        <SubmitButton className="btn-secondary" pendingText="Saving…">Save employer details</SubmitButton>
      </form>
    </div>
  );
}
