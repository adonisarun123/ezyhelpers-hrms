"use client";
import { useOptimistic, useTransition } from "react";

const Star = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 24 24" className={`h-5 w-5 ${on ? "fill-amber-400 text-amber-400" : "fill-none text-slate-300"}`} stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
    <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.5Z" strokeLinejoin="round" />
  </svg>
);

export function StarsDisplay({ value }: { value: number | null }) {
  if (!value) return null;
  return (
    <span className="inline-flex" aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} on={i <= value} />)}
    </span>
  );
}

/** Click a star to rate; click the same star again to clear. */
export function StarsInput({ value, onRate }: { value: number | null; onRate: (n: number) => Promise<void> }) {
  const [v, setV] = useOptimistic(value);
  const [, start] = useTransition();
  return (
    <span className="inline-flex" role="radiogroup" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((i) => (
        <button key={i} type="button" role="radio" aria-checked={v === i} aria-label={`${i} star${i > 1 ? "s" : ""}`}
          className="rounded p-0.5 hover:scale-110"
          onClick={() => start(async () => { const n = v === i ? 0 : i; setV(n || null); await onRate(n); })}>
          <Star on={!!v && i <= v} />
        </button>
      ))}
    </span>
  );
}
