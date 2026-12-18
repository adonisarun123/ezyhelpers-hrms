"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import type { Recipient } from "@/app/santa/actions";

function domain(link: string) {
  try { return new URL(link).hostname.replace(/^www\./, ""); } catch { return ""; }
}

/**
 * The sealed gift box. The name is fetched only when the person taps, so it
 * never sits in the page, link previews or browser history. Hidden again when
 * the tab is hidden.
 */
export function GiftReveal({ reveal, openedBefore, budget }: {
  reveal: () => Promise<{ ok: true; who: Recipient } | { ok: false; message: string }>;
  openedBefore: boolean;
  budget: string;
}) {
  const [who, setWho] = useState<Recipient | null>(null);
  const [stage, setStage] = useState<"sealed" | "opening" | "open" | "hidden">("sealed");
  const [error, setError] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const [pending, start] = useTransition();
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const hide = () => { if (document.visibilityState === "hidden") setStage((s) => (s === "open" ? "hidden" : s)); };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);
  useEffect(() => { if (stage === "open") heading.current?.focus(); }, [stage]);

  const open = () => {
    setError(null);
    const timer = setTimeout(() => setSlow(true), 2000);
    start(async () => {
      try {
        const r = await reveal();
        if (!r.ok) { setError(r.message); return; }
        setWho(r.who);
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (reduce) setStage("open");
        else { setStage("opening"); setTimeout(() => setStage("open"), 1100); }
      } catch {
        setError("Couldn't reach the server. Check your connection and try again.");
      } finally {
        clearTimeout(timer);
        setSlow(false);
      }
    });
  };

  if (stage === "open" && who) {
    return (
      <div className="santa-tag relative overflow-hidden rounded-2xl border border-[#e8dcc4] bg-white p-6 shadow-sm">
        <div className="absolute inset-x-0 top-0 h-1.5 bg-[#A3213B]" aria-hidden="true" />
        <p className="text-sm font-medium text-[#A3213B]">You&apos;re buying for</p>
        <h2 ref={heading} tabIndex={-1} className="mt-1 font-serif text-3xl leading-tight break-words text-[#103D32] outline-none">{who.name}</h2>
        {who.department && <p className="text-sm text-slate-600">{who.department}</p>}
        <p className="mt-2 text-sm text-slate-600">Budget {budget}</p>
        <div className="my-5 flex items-center gap-3" aria-hidden="true"><span className="h-px flex-1 bg-[#C49142]/50" /><span className="text-[#C49142]">✦</span><span className="h-px flex-1 bg-[#C49142]/50" /></div>

        {who.ideas.length === 0 && !who.likes ? (
          <p className="text-sm text-slate-600">No ideas added yet. Check back later, or pick something thoughtful within the budget.</p>
        ) : (
          <div className="space-y-4">
            {who.ideas.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-[#103D32]">Their wishlist</h3>
                <ol className="mt-2 space-y-2">
                  {who.ideas.map((i, k) => (
                    <li key={k} className="rounded-lg bg-[#FFFAF1] px-3 py-2 text-sm">
                      <div className="font-medium text-slate-900">{i.title}</div>
                      {i.note && <div className="text-slate-600">{i.note}</div>}
                      {i.link && <a href={i.link} target="_blank" rel="noopener noreferrer" className="text-[#A3213B] underline underline-offset-2">Open on {domain(i.link)} ↗</a>}
                    </li>
                  ))}
                </ol>
              </div>
            )}
            {who.likes && <Field label="Things they like">{who.likes}</Field>}
          </div>
        )}
        {who.avoid && <Field label="Please avoid">{who.avoid}</Field>}
        {who.dietary && <Field label="Food notes">{who.dietary}</Field>}
        {who.deliveryNote && <Field label="Handover note">{who.deliveryNote}</Field>}

        <button type="button" onClick={() => setStage("hidden")} className="mt-6 min-h-11 rounded-full border border-[#103D32]/20 px-4 text-sm font-medium text-[#103D32] hover:bg-[#103D32]/5">Hide name</button>
      </div>
    );
  }

  const opening = stage === "opening";
  return (
    <div className="rounded-2xl border border-[#e8dcc4] bg-white p-6 text-center shadow-sm">
      <div className={`santa-box flex justify-center ${opening ? "is-opening" : ""}`} aria-hidden="true">
        <svg viewBox="0 0 160 150" className="h-40 w-40">
          <g className="santa-lid">
            <path d="M80 34c-10-18-32-22-34-10s20 12 34 10Zm0 0c10-18 32-22 34-10s-20 12-34 10Z" fill="none" stroke="#C49142" strokeWidth="6" strokeLinecap="round" />
            <rect x="18" y="34" width="124" height="26" rx="5" fill="#A3213B" />
            <rect x="72" y="34" width="16" height="26" fill="#C49142" />
          </g>
          <rect x="26" y="60" width="108" height="80" rx="5" fill="#8c1c32" />
          <rect x="72" y="60" width="16" height="80" fill="#C49142" />
        </svg>
      </div>
      {stage === "hidden" ? (
        <>
          <h2 className="mt-3 font-serif text-2xl text-[#103D32]">Name hidden</h2>
          <p className="mt-1 text-sm text-slate-600">Tap to see it again.</p>
          <button type="button" onClick={() => setStage("open")} className="santa-btn mt-5">Show my person</button>
        </>
      ) : (
        <>
          <h2 className="mt-3 font-serif text-2xl text-[#103D32]">{openedBefore ? "Your gift tag" : "Your gift tag is ready"}</h2>
          <p className="mt-1 text-sm text-slate-600">Open this somewhere private.</p>
          <button type="button" onClick={open} disabled={pending || opening} className="santa-btn mt-5">
            {pending ? (slow ? "Getting your saved name…" : "Opening…") : openedBefore ? "View my person" : "Reveal my person"}
          </button>
          {error && <p role="alert" className="mt-3 text-sm text-red-700">{error} <button type="button" onClick={open} className="underline">Try again</button></p>}
        </>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mt-4">
      <h3 className="text-sm font-semibold text-[#103D32]">{label}</h3>
      <p className="text-sm whitespace-pre-line text-slate-700">{children}</p>
    </div>
  );
}
