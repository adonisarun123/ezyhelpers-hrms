"use client";
import { useState } from "react";

const split = (g: number) => {
  const basic = Math.round(g * 0.5);
  const hra = Math.round(basic * 0.4);
  return { basic, hra, special: g - basic - hra };
};

/**
 * HR types one number, the monthly gross; it is split into Basic 50%,
 * HRA 40% of Basic and Special allowance. The split can be set by hand.
 */
export function SalaryFields({ basic, hra, special }: { basic: number; hra: number; special: number }) {
  const startGross = basic + hra + special;
  const standard = (() => { const s = split(startGross); return s.basic === basic && s.hra === hra; })();
  const [custom, setCustom] = useState(startGross > 0 && !standard);
  const [gross, setGross] = useState(startGross || 0);
  const [v, setV] = useState({ basic, hra, special });
  const parts = custom ? v : split(gross);
  const total = parts.basic + parts.hra + parts.special;

  return (
    <div className="space-y-4">
      {!custom && (
        <div className="max-w-xs">
          <label className="label" htmlFor="grossInput">Monthly gross salary (₹)</label>
          <input className="input text-lg" id="grossInput" type="number" inputMode="numeric" min={0}
            value={gross || ""} placeholder="e.g. 18000"
            onChange={(e) => setGross(Math.max(0, Math.round(Number(e.target.value) || 0)))} />
          <p className="mt-1 text-xs text-slate-500">The full monthly salary before PF, ESI and tax.</p>
        </div>
      )}

      <div className="rounded-lg bg-slate-50 p-4">
        {custom ? (
          <div className="grid gap-3 sm:grid-cols-3">
            {(["basic", "hra", "special"] as const).map((k) => (
              <div key={k}>
                <label className="label" htmlFor={`f_${k}`}>{{ basic: "Basic", hra: "HRA", special: "Special allowance" }[k]} (₹ / month)</label>
                <input className="input" id={`f_${k}`} type="number" min={0} value={v[k]}
                  onChange={(e) => setV({ ...v, [k]: Math.max(0, Math.round(Number(e.target.value) || 0)) })} />
              </div>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap gap-x-8 gap-y-1 text-sm text-slate-600">
            <span>Basic <strong className="text-slate-900">₹{parts.basic.toLocaleString("en-IN")}</strong></span>
            <span>HRA <strong className="text-slate-900">₹{parts.hra.toLocaleString("en-IN")}</strong></span>
            <span>Special allowance <strong className="text-slate-900">₹{parts.special.toLocaleString("en-IN")}</strong></span>
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>Monthly gross: <strong>₹{total.toLocaleString("en-IN")}</strong></span>
          <button type="button" className="text-brand-700 hover:underline"
            onClick={() => {
              if (custom) { setGross(total); setCustom(false); }
              else { setV(parts); setCustom(true); }
            }}>
            {custom ? "Use the standard split instead" : "Set Basic, HRA and Special myself"}
          </button>
        </div>
      </div>
      <input type="hidden" name="basic" value={parts.basic} />
      <input type="hidden" name="hra" value={parts.hra} />
      <input type="hidden" name="special" value={parts.special} />
    </div>
  );
}
