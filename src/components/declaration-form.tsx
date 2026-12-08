"use client";
import { useState } from "react";
import { SubmitButton } from "./submit-button";

type Values = {
  regime: "new" | "old"; rentMonthly: number; metroCity: boolean; landlordPan: string | null;
  sec80c: number; sec80d: number; homeLoanInterest: number; nps80ccd1b: number; employeeNote: string | null;
};

const rs = (n: number | null) => (n === null ? "—" : `₹${n.toLocaleString("en-IN")}`);

export function DeclarationForm({
  action, initial, estimate, admin, locked,
}: {
  action: (fd: FormData) => Promise<void>;
  initial: Values | null;
  estimate: { newTax: number | null; oldTax: number | null; oldAvailable: boolean } | null;
  admin: boolean;
  locked?: string | null;
}) {
  const [regime, setRegime] = useState<"new" | "old">(initial?.regime ?? "new");
  const v = initial;
  const money = (name: keyof Values, label: string, hint: string) => (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <input className="input" id={name} name={name} type="number" inputMode="numeric" min={0}
        defaultValue={(v?.[name] as number) || ""} placeholder="0" disabled={!!locked} />
      <p className="mt-1 text-xs text-slate-500">{hint}</p>
    </div>
  );

  return (
    <form action={action} className="space-y-5">
      {estimate && (
        <div className="grid gap-3 sm:grid-cols-2">
          {(["new", "old"] as const).map((r) => {
            const t = r === "new" ? estimate.newTax : estimate.oldTax;
            const better = estimate.newTax !== null && estimate.oldTax !== null &&
              (r === "new" ? estimate.newTax <= estimate.oldTax : estimate.oldTax < estimate.newTax);
            return (
              <label key={r} className={`card flex cursor-pointer items-start gap-3 p-4 ${regime === r ? "ring-2 ring-brand-500" : ""} ${r === "old" && !estimate.oldAvailable ? "opacity-60" : ""}`}>
                <input type="radio" name="regime" value={r} checked={regime === r} onChange={() => setRegime(r)}
                  disabled={!!locked || (r === "old" && !estimate.oldAvailable)} className="mt-1 accent-brand-600" />
                <span>
                  <span className="block font-semibold">{r === "new" ? "New regime" : "Old regime"}{better && <span className="badge ml-2 bg-brand-50 text-brand-700">Lower tax</span>}</span>
                  <span className="block text-sm text-slate-500">
                    {r === "new" ? "Lower rates, almost no deductions. Nothing to declare." : "Higher rates, but rent, investments and insurance reduce your tax."}
                  </span>
                  <span className="mt-1 block text-sm">Estimated tax for the year: <strong>{rs(t)}</strong></span>
                  {r === "old" && !estimate.oldAvailable && <span className="block text-xs text-amber-700">HR has not set up old-regime rules for this year yet.</span>}
                </span>
              </label>
            );
          })}
        </div>
      )}
      {!estimate && <input type="hidden" name="regime" value="new" />}
      {estimate && <p className="text-xs text-slate-500">Estimates use your current monthly salary for 12 months and the amounts below as last saved. Save to update them. They are a guide only.</p>}

      {regime === "old" && (
        <div className="card space-y-4 p-5">
          <h3 className="font-semibold">What you pay or invest this year</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            {money("rentMonthly", "Rent you pay each month (₹)", "Leave blank if you don't pay rent. Used for the HRA exemption.")}
            <div>
              <label className="label" htmlFor="landlordPan">Landlord&apos;s PAN</label>
              <input className="input uppercase" id="landlordPan" name="landlordPan" defaultValue={v?.landlordPan ?? ""} placeholder="ABCDE1234F" disabled={!!locked} />
              <p className="mt-1 text-xs text-slate-500">Needed if rent is more than ₹1 lakh a year.</p>
            </div>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" name="metroCity" defaultChecked={v?.metroCity ?? false} className="h-4 w-4 accent-brand-600" disabled={!!locked} />
              I live in Delhi, Mumbai, Kolkata or Chennai
            </label>
            {money("sec80c", "Section 80C investments for the year (₹)", "PF you pay yourself is not needed here. Add PPF, ELSS, life insurance, tuition fees, home-loan principal.")}
            {money("sec80d", "Health insurance premium for the year (₹)", "Section 80D: for yourself, family and parents.")}
            {money("homeLoanInterest", "Home-loan interest for the year (₹)", "For a house you live in.")}
            {money("nps80ccd1b", "Your own extra NPS contribution (₹)", "Section 80CCD(1B).")}
          </div>
          <p className="text-xs text-slate-500">Keep the receipts. HR may ask for proof before the end of the year.</p>
        </div>
      )}

      <div>
        <label className="label" htmlFor="employeeNote">Note for HR (optional)</label>
        <input className="input" id="employeeNote" name="employeeNote" defaultValue={v?.employeeNote ?? ""} maxLength={500} disabled={!!locked} />
      </div>
      {locked ? (
        <p className="text-sm text-slate-500">{locked}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-4">
          <SubmitButton pendingText="Saving…">{admin ? "Save" : "Submit to HR"}</SubmitButton>
          {admin && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="approveNow" defaultChecked className="h-4 w-4 accent-brand-600" /> Approve now
            </label>
          )}
        </div>
      )}
    </form>
  );
}
