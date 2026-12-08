import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { requireAdmin } from "@/lib/auth";
import { defaultTaxYear } from "@/lib/payroll/rules";
import { deleteTaxYear, saveTaxYear } from "../../actions";
import { SubmitButton } from "@/components/submit-button";

export default async function TaxYearPage({ params, searchParams }: PageProps<"/settings/tax/[fy]">) {
  await requireAdmin();
  const fy = Number((await params).fy);
  if (!Number.isInteger(fy) || fy < 2020 || fy > 2100) notFound();
  const { error, ok, draft } = await searchParams;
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
        <form action={deleteTaxYear.bind(null, fy)}>
          <SubmitButton className="btn-danger" confirm={`Remove the income-tax setup for ${label}?`}>Remove {label}</SubmitButton>
        </form>
      )}
    </div>
  );
}
