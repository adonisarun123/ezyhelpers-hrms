"use client";
import { useState } from "react";

export function SalaryFields({ basic, hra, special }: { basic: number; hra: number; special: number }) {
  const [v, setV] = useState({ basic, hra, special });
  const [gross, setGross] = useState("");
  const total = v.basic + v.hra + v.special;

  function split() {
    const g = Math.round(Number(gross));
    if (!g || g < 0) return;
    const b = Math.round(g * 0.5);
    const h = Math.round(b * 0.4);
    setV({ basic: b, hra: h, special: g - b - h });
  }

  const field = (key: "basic" | "hra" | "special", label: string) => (
    <div>
      <label className="label" htmlFor={key}>{label} (₹ / month)</label>
      <input
        className="input"
        id={key}
        name={key}
        type="number"
        min={0}
        value={v[key]}
        onChange={(e) => setV({ ...v, [key]: Number(e.target.value) || 0 })}
      />
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2 rounded-md bg-slate-50 p-3">
        <div className="grow">
          <label className="label" htmlFor="grossHelper">Fill from monthly gross</label>
          <input
            className="input"
            id="grossHelper"
            type="number"
            min={0}
            placeholder="e.g. 18000"
            value={gross}
            onChange={(e) => setGross(e.target.value)}
          />
        </div>
        <button type="button" className="btn-secondary" onClick={split}>
          Split 50% Basic / 40% HRA
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {field("basic", "Basic")}
        {field("hra", "HRA")}
        {field("special", "Special allowance")}
      </div>
      <p className="text-sm text-slate-600">
        Monthly gross: <strong>₹{total.toLocaleString("en-IN")}</strong>
      </p>
    </div>
  );
}
