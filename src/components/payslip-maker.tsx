"use client";
import { useMemo, useState } from "react";
import { computePayslip, daysInMonth, type EsiMode } from "@/lib/payroll/engine";
import { pfCeilingFor, type EsiRules, type PfRules, type PtRules } from "@/lib/payroll/rules";
import { makerTotals, type MakerInput } from "@/lib/payslip-maker";

export type MakerEmployee = {
  id: number; name: string; empCode: string; designation: string; pan: string; uan: string; bankAccount: string;
  left: boolean; dateOfBirth: string | null;
  basic: number; hra: number; medical: number; conveyance: number; special: number;
  pfApplicable: boolean; esiMode: EsiMode; ptApplicable: boolean;
};
export type MakerRates = { pf: PfRules; newCeiling: number | null; newCeilingFrom: string | null; esi: EsiRules; pt: PtRules };

const EARN = [
  ["basic", "Basic Salary"], ["hra", "House Rent Allowance"], ["medical", "Medical Allowance"],
  ["conveyance", "Conveyance Allowance"], ["special", "Special Allowance"], ["incentive", "Bonus / Incentive"],
] as const;
const DED = [
  ["pfEmployee", "Provident Fund"], ["esiEmployee", "ESI"], ["pt", "Professional Tax"], ["tds", "Income Tax (TDS)"], ["recovery", "Advance / Other Recovery"],
] as const;
type Key = (typeof EARN)[number][0] | (typeof DED)[number][0];

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const int = (v: string) => Math.max(0, Math.round(Number(v) || 0));

function Money({ id, label, value, calc, onChange, onReset }: {
  id: string; label: string; value: number; calc: number | null; onChange: (n: number) => void; onReset: () => void;
}) {
  const edited = calc !== null && value !== calc;
  return (
    <tr>
      <th scope="row" className="py-1.5 pr-3 text-left font-normal text-slate-700">
        <label htmlFor={id}>{label}</label>
        {edited && (
          <button type="button" onClick={onReset} className="ml-2 text-xs text-brand-700 hover:underline">
            Use worked-out {inr(calc)}
          </button>
        )}
      </th>
      <td className="w-36 py-1.5">
        <input id={id} className={`input text-right tabular-nums ${edited ? "border-amber-400!" : ""}`} type="number" min={0} inputMode="numeric"
          value={value || ""} placeholder="0" onChange={(e) => onChange(int(e.target.value))} />
      </td>
    </tr>
  );
}

/**
 * HR picks a person and a month; salary and PF, ESI and PT are worked out
 * from the same rules as payroll, and every amount can be changed before
 * downloading the PDF.
 */
export function PayslipMaker({ employees, rates, defaultPeriod, preselect }: {
  employees: MakerEmployee[]; rates: MakerRates | null; defaultPeriod: string; preselect: number | null;
}) {
  const [empId, setEmpId] = useState<number | null>(preselect && employees.some((e) => e.id === preselect) ? preselect : null);
  const emp = employees.find((e) => e.id === empId) ?? null;
  const [who, setWho] = useState({ name: emp?.name ?? "", empCode: emp?.empCode ?? "", designation: emp?.designation ?? "", pan: emp?.pan ?? "", uan: emp?.uan ?? "", bankAccount: emp?.bankAccount ?? "" });
  const [monthly, setMonthly] = useState({ basic: emp?.basic ?? 0, hra: emp?.hra ?? 0, medical: emp?.medical ?? 0, conveyance: emp?.conveyance ?? 0, special: emp?.special ?? 0 });
  const [period, setPeriod] = useState(defaultPeriod);
  const [lop, setLop] = useState(0);
  const [extra, setExtra] = useState({ incentive: 0, reimbursement: 0, recovery: 0, tds: 0 });
  const [over, setOver] = useState<Partial<Record<Key, number>>>({});
  const [note, setNote] = useState("");

  const pick = (id: number | null) => {
    setEmpId(id);
    const e = employees.find((x) => x.id === id);
    setWho({ name: e?.name ?? "", empCode: e?.empCode ?? "", designation: e?.designation ?? "", pan: e?.pan ?? "", uan: e?.uan ?? "", bankAccount: e?.bankAccount ?? "" });
    setMonthly({ basic: e?.basic ?? 0, hra: e?.hra ?? 0, medical: e?.medical ?? 0, conveyance: e?.conveyance ?? 0, special: e?.special ?? 0 });
    setOver({});
  };

  const [py, pm] = period.split("-").map(Number);
  const dim = py && pm ? daysInMonth(py, pm) : 30;
  const lopDays = Math.min(dim, Math.max(0, lop));

  // Worked-out amounts, from the same engine payroll uses (without income tax, which HR types in).
  const calc = useMemo(() => {
    if (!py || !pm) return null;
    const salary = {
      payrollStatus: "on_payroll" as const, ...monthly,
      pfApplicable: emp ? emp.pfApplicable : true, esiMode: emp?.esiMode ?? ("auto" as EsiMode), ptApplicable: emp ? emp.ptApplicable : true,
      tdsApplicable: false, dateOfBirth: emp?.dateOfBirth ?? null,
    };
    if (!rates) {
      const f = (dim - lopDays) / dim;
      const r = (n: number) => Math.round(n * f);
      return { basic: r(monthly.basic), hra: r(monthly.hra), medical: r(monthly.medical), conveyance: r(monthly.conveyance), special: r(monthly.special), pfEmployee: null, esiEmployee: null, pt: null, pfEmployerEps: 0, pfEmployerEpf: 0, esiEmployer: 0, ceiling: null };
    }
    const ceiling = pfCeilingFor({ pfWageCeiling: rates.pf.wageCeiling, pfNewWageCeiling: rates.newCeiling, pfNewCeilingFrom: rates.newCeilingFrom }, py, pm);
    try {
      const c = computePayslip(salary, { year: py, month: pm, lopDays, extras: { incentive: extra.incentive } }, { grossPaid: 0, tdsDeducted: 0 },
        { pf: { ...rates.pf, wageCeiling: ceiling }, esi: rates.esi, pt: rates.pt, tax: null });
      return { ...c, ceiling };
    } catch {
      return null;
    }
  }, [py, pm, dim, lopDays, monthly, emp, rates, extra.incentive]);

  const val = (k: Key): number => {
    if (over[k] !== undefined) return over[k]!;
    if (k === "incentive" || k === "recovery" || k === "tds") return extra[k];
    const c = calc as Record<string, number | null> | null;
    return c?.[k] ?? 0;
  };
  const calcOf = (k: Key): number | null => {
    if (k === "incentive" || k === "recovery" || k === "tds") return null;
    const c = calc as Record<string, number | null> | null;
    return c?.[k] ?? null;
  };
  const set = (k: Key, n: number) => {
    if (k === "incentive" || k === "recovery" || k === "tds") setExtra({ ...extra, [k]: n });
    else setOver({ ...over, [k]: n });
  };
  const reset = (k: Key) => { const o = { ...over }; delete o[k]; setOver(o); };

  const earnings = EARN.map(([k, l]) => [l, val(k)] as [string, number]);
  const deductions = DED.map(([k, l]) => [l, val(k)] as [string, number]);
  const t = makerTotals({ earnings, deductions, reimbursement: extra.reimbursement });
  const data: MakerInput = {
    employeeId: empId, ...who, period, daysInMonth: dim, lopDays, earnings, deductions, reimbursement: extra.reimbursement,
    employer: calc && rates ? [["PF - pension (EPS)", calc.pfEmployerEps], ["PF - provident fund (EPF)", calc.pfEmployerEpf], ["ESI", calc.esiEmployer]] : [],
    note,
  };
  const canMake = who.name.trim() !== "" && t.net >= 0 && t.gross > 0;

  return (
    <form method="post" action="/payroll/payslip-maker/pdf" className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <input type="hidden" name="data" value={JSON.stringify(data)} />
      <div className="space-y-6">
        <section className="card space-y-4 p-5">
          <h2 className="font-semibold">Who and which month</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="label" htmlFor="pm-emp">Employee</label>
              <select id="pm-emp" className="input" value={empId ?? ""} onChange={(e) => pick(e.target.value ? Number(e.target.value) : null)}>
                <option value="">Someone not in the list (type their details)</option>
                <optgroup label="Working here">
                  {employees.filter((e) => !e.left).map((e) => <option key={e.id} value={e.id}>{e.name} ({e.empCode})</option>)}
                </optgroup>
                {employees.some((e) => e.left) && (
                  <optgroup label="Have left">
                    {employees.filter((e) => e.left).map((e) => <option key={e.id} value={e.id}>{e.name} ({e.empCode})</option>)}
                  </optgroup>
                )}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="pm-month">Month</label>
              <input id="pm-month" className="input" type="month" required value={period} onChange={(e) => setPeriod(e.target.value)} />
            </div>
            {([["name", "Name on payslip"], ["empCode", "Employee code"], ["designation", "Designation"], ["pan", "PAN"], ["uan", "UAN"], ["bankAccount", "Bank account"]] as const).map(([k, l]) => (
              <div key={k}>
                <label className="label" htmlFor={`pm-${k}`}>{l}</label>
                <input id={`pm-${k}`} className={`input ${k === "pan" ? "uppercase" : ""}`} value={who[k]} required={k === "name"}
                  onChange={(e) => setWho({ ...who, [k]: e.target.value })} />
              </div>
            ))}
            <div>
              <label className="label" htmlFor="pm-lop">Loss-of-pay days</label>
              <input id="pm-lop" className="input tabular-nums" type="number" min={0} max={dim} step={0.5} value={lop || ""} placeholder="0"
                onChange={(e) => setLop(Math.max(0, Number(e.target.value) || 0))} />
              <p className="mt-1 text-xs text-slate-500">{dim} days in the month; paid days {dim - lopDays}.</p>
            </div>
          </div>
        </section>

        <section className="card space-y-3 p-5">
          <div>
            <h2 className="font-semibold">Monthly salary</h2>
            <p className="text-sm text-slate-500">Full-month amounts. Earnings below are reduced for loss-of-pay days.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-5">
            {(["basic", "hra", "medical", "conveyance", "special"] as const).map((k) => (
              <div key={k}>
                <label className="label" htmlFor={`pm-m-${k}`}>{{ basic: "Basic", hra: "HRA", medical: "Medical", conveyance: "Conveyance", special: "Special" }[k]}</label>
                <input id={`pm-m-${k}`} className="input tabular-nums" type="number" min={0} value={monthly[k] || ""} placeholder="0"
                  onChange={(e) => { setMonthly({ ...monthly, [k]: int(e.target.value) }); reset(k); }} />
              </div>
            ))}
          </div>
        </section>

        <div className="grid gap-6 md:grid-cols-2">
          <section className="card p-5">
            <h2 className="mb-2 font-semibold">Earnings</h2>
            <table className="w-full text-sm"><tbody>
              {EARN.map(([k, l]) => <Money key={k} id={`pm-e-${k}`} label={l} value={val(k)} calc={calcOf(k)} onChange={(n) => set(k, n)} onReset={() => reset(k)} />)}
              <tr>
                <th scope="row" className="py-1.5 pr-3 text-left font-normal text-slate-700"><label htmlFor="pm-reimb">Reimbursement (not taxed)</label></th>
                <td className="py-1.5"><input id="pm-reimb" className="input text-right tabular-nums" type="number" min={0} value={extra.reimbursement || ""} placeholder="0"
                  onChange={(e) => setExtra({ ...extra, reimbursement: int(e.target.value) })} /></td>
              </tr>
            </tbody></table>
          </section>
          <section className="card p-5">
            <h2 className="mb-2 font-semibold">Deductions</h2>
            <table className="w-full text-sm"><tbody>
              {DED.map(([k, l]) => <Money key={k} id={`pm-d-${k}`} label={l} value={val(k)} calc={calcOf(k)} onChange={(n) => set(k, n)} onReset={() => reset(k)} />)}
            </tbody></table>
            {!rates && <p className="mt-2 text-xs text-amber-800">PF, ESI and PT rates aren&apos;t filled in under Settings, so type these yourself.</p>}
            {calc?.ceiling && <p className="mt-2 text-xs text-slate-500">PF uses the ₹{calc.ceiling.toLocaleString("en-IN")} wage ceiling for this month. Type income tax yourself.</p>}
          </section>
        </div>

        <section className="card p-5">
          <label className="label" htmlFor="pm-note">Note printed on the payslip (optional)</label>
          <input id="pm-note" className="input" maxLength={160} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Full and final settlement" />
        </section>
      </div>

      <aside className="lg:sticky lg:top-6 lg:self-start">
        <section className="card overflow-hidden">
          <div className="bg-brand-800 px-5 py-4 text-white">
            <p className="text-sm text-brand-100">{who.name || "No one picked yet"}</p>
            <p className="mt-1 text-3xl font-semibold tabular-nums">{inr(t.net)}</p>
            <p className="text-sm text-brand-100">take-home</p>
          </div>
          <dl className="space-y-2 p-5 text-sm">
            <div className="flex justify-between"><dt className="text-slate-500">Gross earnings</dt><dd className="tabular-nums">{inr(t.gross)}</dd></div>
            {extra.reimbursement > 0 && <div className="flex justify-between"><dt className="text-slate-500">Reimbursement</dt><dd className="tabular-nums">{inr(extra.reimbursement)}</dd></div>}
            <div className="flex justify-between"><dt className="text-slate-500">Deductions</dt><dd className="tabular-nums">− {inr(t.totalDeductions)}</dd></div>
          </dl>
          <div className="border-t border-slate-100 p-5">
            <button type="submit" className="btn w-full" disabled={!canMake}>Download payslip PDF</button>
            {t.net < 0 && <p className="mt-2 text-xs text-red-700">Deductions are more than the pay.</p>}
            {!who.name.trim() && <p className="mt-2 text-xs text-slate-500">Pick an employee or type a name first.</p>}
          </div>
        </section>
      </aside>
    </form>
  );
}
