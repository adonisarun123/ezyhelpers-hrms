"use client";
import { useState } from "react";
import { splitGross } from "@/lib/payroll/engine";

type Parts = { basic: number; hra: number; medical: number; conveyance: number; special: number };
const KEYS = ["basic", "hra", "medical", "conveyance", "special"] as const;
const LABELS: Record<keyof Parts, string> = {
  basic: "Basic salary",
  hra: "House rent allowance (HRA)",
  medical: "Medical allowance",
  conveyance: "Conveyance allowance",
  special: "Special allowance",
};
const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const sum = (p: Parts) => KEYS.reduce((t, k) => t + p[k], 0);

/**
 * HR types one number, the monthly gross; it is split into Basic 50%, HRA 40%
 * of Basic, Medical, Conveyance and Special allowance. Every part can also be
 * set by hand.
 */
export function SalaryFields(initial: Parts) {
  const startGross = sum(initial);
  const std = splitGross(startGross);
  const isStandard = KEYS.every((k) => std[k] === initial[k]);
  const [custom, setCustom] = useState(startGross > 0 && !isStandard);
  const [gross, setGross] = useState(startGross || 0);
  const [v, setV] = useState<Parts>(initial);
  const parts: Parts = custom ? v : splitGross(gross);
  const total = sum(parts);

  return (
    <div className="space-y-4">
      {!custom && (
        <div className="max-w-xs">
          <label className="label" htmlFor="grossInput">Monthly gross salary (₹)</label>
          <input className="input text-lg tabular-nums" id="grossInput" type="number" inputMode="numeric" min={0}
            value={gross || ""} placeholder="e.g. 18000"
            onChange={(e) => setGross(Math.max(0, Math.round(Number(e.target.value) || 0)))} />
          <p className="mt-1 text-xs text-slate-500">The full monthly salary before PF, ESI and tax.</p>
        </div>
      )}

      <div className="rounded-lg border border-slate-200">
        <table className="w-full text-sm">
          <caption className="sr-only">Salary break-up per month</caption>
          <tbody className="divide-y divide-slate-100">
            {KEYS.map((k) => (
              <tr key={k}>
                <th scope="row" className="px-4 py-2 text-left font-normal text-slate-600">
                  <label htmlFor={`f_${k}`}>{LABELS[k]}</label>
                </th>
                <td className="w-44 px-4 py-1.5 text-right">
                  {custom ? (
                    <input className="input text-right tabular-nums" id={`f_${k}`} type="number" min={0} value={v[k]}
                      onChange={(e) => setV({ ...v, [k]: Math.max(0, Math.round(Number(e.target.value) || 0)) })} />
                  ) : (
                    <span id={`f_${k}`} className="font-medium tabular-nums text-slate-900">{inr(parts[k])}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-slate-200 bg-slate-50">
              <th scope="row" className="px-4 py-2 text-left font-semibold">Monthly gross</th>
              <td className="px-4 py-2 text-right font-semibold tabular-nums">{inr(total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="text-xs text-slate-500">
          {custom ? "You are setting each part yourself." : "Standard split: Basic is half of gross, HRA is 40% of Basic, Medical ₹1,250, Conveyance ₹1,600, the rest is Special."}
        </p>
        <button type="button" className="font-medium text-brand-700 hover:underline"
          onClick={() => {
            if (custom) { setGross(total); setCustom(false); }
            else { setV(parts); setCustom(true); }
          }}>
          {custom ? "Use the standard split" : "Set each part myself"}
        </button>
      </div>
      {KEYS.map((k) => <input key={k} type="hidden" name={k} value={parts[k]} />)}
    </div>
  );
}
