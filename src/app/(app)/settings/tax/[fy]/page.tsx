import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { requirePermission } from "@/lib/auth";
import { defaultOldRegime, defaultTaxYear } from "@/lib/payroll/rules";
import { deleteTaxYear, saveOldRegime, saveTaxYear } from "../../actions";
import { SubmitButton } from "@/components/submit-button";

export default async function TaxYearPage({ params, searchParams }: PageProps<"/settings/tax/[fy]">) {
  await requirePermission("settings");
  const fy = Number((await params).fy);
  if (!Number.isInteger(fy) || fy < 2020 || fy > 2100) notFound();
  const { error, ok, draft, olddraft } = await searchParams;
  const saved = await db.query.taxYears.findFirst({ where: eq(schema.taxYears.fyStart, fy) });
  const d = defaultTaxYear(fy);
  const useDraft = draft === "1";
  const v = saved && !useDraft
    ? saved
    : useDraft
      ? { standardDeduction: d.standardDeduction, rebateIncomeLimit: d.rebateIncomeLimit, rebateMax: d.rebateMax, cessPct: d.cessRate * 100, surchargeThreshold: d.surchargeThreshold, slabs: d.slabs.map((s) => ({ upTo: s.upTo, ratePct: s.rate * 100 })) }
      : null;
  const slabs = Array.from({ length: 10 }, (_, i) => v?.slabs[i] ?? null);
  const label = `FY ${fy}-${String(fy + 1).slice(2)}`;
  const od = defaultOldRegime();
  const o = olddraft === "1"
    ? { ...od, slabs: od.slabs.map((x) => ({ upTo: x.upTo, ratePct: x.rate * 100 })), hraMetroPct: od.hraMetroRate * 100, hraOtherPct: od.hraOtherRate * 100 }
    : saved?.oldRegime ?? null;
  const oldSlabs = Array.from({ length: 6 }, (_, i) => o?.slabs[i] ?? null);

  const field = (name: string, text: string, value: number | undefined, hint: number) => (
    <div>
      <label className="label" htmlFor={name}>{text}</label>
      <input className="input" id={name} name={name} type="number" step="any" min={0} defaultValue={value ?? ""} placeholder={`Suggested: ${hint}`} />
    </div>
  );

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Link href="/settings" className="text-sm text-slate-500 hover:underline">← Settings</Link>
        <h1 className="text-2xl font-semibold">Income tax, {label}</h1>
        <p className="text-sm text-slate-500">New tax regime. Amounts in ₹ per year.</p>
      </div>
      <Flash error={error} ok={ok} />
      {!saved && !useDraft && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Not set up yet. Enter the figures your CA confirms, or{" "}
          <Link className="font-medium underline" href={`/settings/tax/${fy}?draft=1`}>start from the draft suggestions</Link>.
        </div>
      )}
      {useDraft && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Draft suggestions loaded into the form. Nothing is saved until you press Save.
        </div>
      )}
      <form action={saveTaxYear.bind(null, fy)} className="space-y-6">
        <section className="card grid gap-4 p-5 sm:grid-cols-3">
          {field("standardDeduction", "Standard deduction", v?.standardDeduction, d.standardDeduction)}
          {field("rebateIncomeLimit", "Rebate: tax is nil up to taxable income of", v?.rebateIncomeLimit, d.rebateIncomeLimit)}
          {field("rebateMax", "Rebate: maximum amount", v?.rebateMax, d.rebateMax)}
          {field("cessPct", "Health and education cess (%)", v?.cessPct, d.cessRate * 100)}
          {field("surchargeThreshold", "Stop and compute by hand above income of", v?.surchargeThreshold, d.surchargeThreshold)}
        </section>
        <section className="card p-5">
          <h2 className="mb-1 font-semibold">Slabs</h2>
          <p className="mb-3 text-sm text-slate-500">In ascending order. Leave &quot;up to&quot; empty on the last slab.</p>
          <table className="table">
            <thead><tr><th>#</th><th>Taxable income up to (₹)</th><th>Rate (%)</th></tr></thead>
            <tbody>
              {slabs.map((s, i) => (
                <tr key={i}>
                  <td className="text-slate-500">{i + 1}</td>
                  <td><input className="input" name={`upTo_${i}`} type="number" min={1} step={1} defaultValue={s?.upTo ?? ""} /></td>
                  <td><input className="input" name={`rate_${i}`} type="number" min={0} max={100} step="any" defaultValue={s ? s.ratePct : ""} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <div className="flex gap-2">
          <SubmitButton pendingText="Saving…">Save {label}</SubmitButton>
        </div>
      </form>
      {saved && (
        <form id="old" action={saveOldRegime.bind(null, fy)} className="card space-y-4 p-5">
          <div>
            <h2 className="font-semibold">Old regime <span className="font-normal text-slate-500">(only needed if someone chooses it)</span></h2>
            <p className="text-sm text-slate-500">
              Used for staff whose approved tax declaration says &ldquo;old regime&rdquo;. Cess and the surcharge limit are shared with the new regime above.
              {!o && <> <Link className="font-medium text-brand-700 underline" href={`/settings/tax/${fy}?olddraft=1#old`}>Start from the draft suggestions</Link>.</>}
            </p>
            {olddraft === "1" && <p className="mt-1 text-sm text-amber-800">Draft suggestions loaded. Have your CA check them, then press Save.</p>}
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {field("o_standardDeduction", "Standard deduction", o?.standardDeduction, od.standardDeduction)}
            {field("o_rebateIncomeLimit", "Rebate: tax is nil up to taxable income of", o?.rebateIncomeLimit, od.rebateIncomeLimit)}
            {field("o_rebateMax", "Rebate: maximum amount", o?.rebateMax, od.rebateMax)}
            {field("o_cap80c", "Section 80C limit", o?.cap80c, od.cap80c)}
            {field("o_cap80d", "Section 80D limit (health insurance, total)", o?.cap80d, od.cap80d)}
            {field("o_capHomeLoanInterest", "Home-loan interest limit", o?.capHomeLoanInterest, od.capHomeLoanInterest)}
            {field("o_cap80ccd1b", "Section 80CCD(1B) NPS limit", o?.cap80ccd1b, od.cap80ccd1b)}
            {field("o_hraMetroPct", "HRA exemption: % of Basic, metro", o?.hraMetroPct, od.hraMetroRate * 100)}
            {field("o_hraOtherPct", "HRA exemption: % of Basic, other cities", o?.hraOtherPct, od.hraOtherRate * 100)}
          </div>
          <table className="table">
            <thead><tr><th>#</th><th>Taxable income up to (₹)</th><th>Rate (%)</th></tr></thead>
            <tbody>
              {oldSlabs.map((x, i) => (
                <tr key={i}>
                  <td className="text-slate-500">{i + 1}</td>
                  <td><input className="input" name={`o_upTo_${i}`} type="number" min={1} step={1} defaultValue={x?.upTo ?? ""} /></td>
                  <td><input className="input" name={`o_rate_${i}`} type="number" min={0} max={100} step="any" defaultValue={x ? x.ratePct : ""} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <SubmitButton className="btn-secondary" pendingText="Saving…">Save old regime</SubmitButton>
        </form>
      )}
      {saved && (
        <form action={deleteTaxYear.bind(null, fy)}>
          <SubmitButton className="btn-danger" confirm={`Remove the income-tax setup for ${label}?`}>Remove {label}</SubmitButton>
        </form>
      )}
    </div>
  );
}
