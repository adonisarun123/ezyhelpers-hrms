"use client";
import Link from "next/link";
import { useMemo, useState } from "react";

const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
const HUES = ["#d42d4b", "#1f7a5c", "#c98a1b", "#2b6cb0", "#8e3fb0", "#0f8a8a"];

/** Searchable grid of names on the group link. */
export function NamePicker({ token, people, canClaim }: {
  token: string;
  people: Array<{ id: number; name: string; claimed: boolean }>;
  canClaim: boolean;
}) {
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? people.filter((p) => p.name.toLowerCase().includes(s)) : people;
  }, [q, people]);
  return (
    <div>
      <label htmlFor="find" className="sr-only">Find your name</label>
      <input id="find" value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔍  Find your name" autoComplete="off"
        className="w-full rounded-2xl border border-white/20 bg-white/95 px-4 py-3 text-base text-[#103D32] outline-none placeholder:text-slate-500 focus:ring-4 focus:ring-[#ffd166]/50" />
      <ul className="mt-4 grid grid-cols-2 gap-2.5">
        {shown.map((p, i) => (
          <li key={p.id} className="fade-up" style={{ animationDelay: `${Math.min(i, 20) * 0.03}s` }}>
            <Link href={`/santa/e/${token}?pick=${p.id}`}
              className="flex min-h-16 items-center gap-3 rounded-2xl border border-white/15 bg-white/10 p-3 text-left backdrop-blur transition hover:border-[#ffd166]/60 hover:bg-white/15 active:scale-[0.98]">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white shadow" style={{ background: HUES[p.id % HUES.length] }}>{initials(p.name)}</span>
              <span className="min-w-0">
                <span className="block text-[15px] leading-tight font-medium break-words">{p.name}</span>
                <span className="mt-0.5 block text-xs text-white/60">{p.claimed ? "🔒 Enter PIN" : canClaim ? "Tap if this is you" : "Ask HR"}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {shown.length === 0 && <p className="mt-6 text-center text-white/70">No name matches. Ask HR to add you.</p>}
    </div>
  );
}
