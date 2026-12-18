"use client";
import { useEffect, useRef, useState } from "react";
import type { Recipient } from "@/app/santa/actions";

const COLORS = ["#ff5a6e", "#ffd166", "#7bdff2", "#b9fbc0", "#ffffff", "#e0a93b"];
type Piece = { cx: number; cy: number; cr: number; color: string; delay: number; w: number };

function makeConfetti(n = 70): Piece[] {
  return Array.from({ length: n }, () => {
    const a = Math.random() * Math.PI * 2;
    const d = 120 + Math.random() * 260;
    return {
      cx: Math.cos(a) * d, cy: Math.sin(a) * d - 120 + Math.random() * 60, cr: (Math.random() - 0.5) * 1080,
      color: COLORS[Math.floor(Math.random() * COLORS.length)], delay: Math.random() * 0.25, w: 6 + Math.random() * 6,
    };
  });
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The big moment: a glowing gift bobs on the page; a tap shakes it, the lid
 * flies off in a flash of light and confetti, and the name rises out letter by
 * letter. The name is fetched only on tap and hidden again if the tab is hidden.
 */
export function FestiveReveal({ reveal, firstName, openedBefore }: {
  reveal: () => Promise<{ ok: true; who: Recipient } | { ok: false; message: string }>;
  firstName: string;
  openedBefore: boolean;
}) {
  const [stage, setStage] = useState<"idle" | "shaking" | "burst" | "shown" | "hidden">("idle");
  const [who, setWho] = useState<Recipient | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confetti, setConfetti] = useState<Piece[]>([]);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const hide = () => { if (document.visibilityState === "hidden") setStage((s) => (s === "shown" ? "hidden" : s)); };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);
  useEffect(() => { if (stage === "shown") heading.current?.focus(); }, [stage]);

  const open = async () => {
    if (stage !== "idle") return;
    setError(null);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setStage("shaking");
    try {
      const [r] = await Promise.all([reveal(), wait(reduce ? 0 : 1100)]);
      if (!r.ok) { setError(r.message); setStage("idle"); return; }
      setWho(r.who);
      if (reduce) { setStage("shown"); return; }
      setConfetti(makeConfetti());
      setStage("burst");
      await wait(850);
      setStage("shown");
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
      setStage("idle");
    }
  };

  const showName = stage === "shown" && who;
  return (
    <div className="mt-8 text-center">
      {!showName && stage !== "hidden" && (
        <>
          <p className="fade-up text-lg text-white/85">{openedBefore ? `Welcome back, ${firstName}!` : `${firstName}, your Secret Santa match is inside…`}</p>
          <div className="relative mt-10 mb-8" style={{ perspective: 800 }}>
            <button type="button" onClick={open} disabled={stage !== "idle"} aria-label="Open your gift"
              className={`gift ${stage === "idle" ? "idle" : stage === "shaking" ? "shaking" : "burst"} focus-visible:outline-none`}>
              <span className="gift-glow" />
              <svg viewBox="0 0 200 200" className="relative h-full w-full overflow-visible drop-shadow-[0_20px_30px_rgba(0,0,0,0.45)]">
                <g className="gift-body">
                  <rect x="30" y="88" width="140" height="102" rx="10" fill="#b4233f" />
                  <rect x="30" y="88" width="140" height="102" rx="10" fill="url(#shade)" />
                  <rect x="90" y="88" width="20" height="102" fill="#f5c451" />
                  <circle cx="58" cy="130" r="4" fill="#ffd9a0" opacity=".7" /><circle cx="140" cy="160" r="4" fill="#ffd9a0" opacity=".7" /><circle cx="135" cy="112" r="3" fill="#ffd9a0" opacity=".7" /><circle cx="62" cy="170" r="3" fill="#ffd9a0" opacity=".7" />
                </g>
                <g className="gift-lid">
                  <path d="M100 60c-16-30-50-36-52-16-2 18 34 18 52 16Zm0 0c16-30 50-36 52-16 2 18-34 18-52 16Z" fill="#f5c451" stroke="#d9a33a" strokeWidth="3" />
                  <rect x="20" y="58" width="160" height="34" rx="8" fill="#d42d4b" />
                  <rect x="90" y="58" width="20" height="34" fill="#f5c451" />
                </g>
                <defs>
                  <linearGradient id="shade" x1="0" x2="1"><stop offset="0" stopColor="#000" stopOpacity=".12" /><stop offset=".5" stopColor="#fff" stopOpacity=".08" /><stop offset="1" stopColor="#000" stopOpacity=".2" /></linearGradient>
                </defs>
              </svg>
              {stage === "burst" && (
                <>
                  <span className="burst-flash" />
                  {confetti.map((c, i) => (
                    <span key={i} className="confetti" style={{ background: c.color, width: c.w, animationDelay: `${c.delay}s`, ["--cx" as string]: `${c.cx}px`, ["--cy" as string]: `${c.cy}px`, ["--cr" as string]: `${c.cr}deg` }} />
                  ))}
                </>
              )}
            </button>
          </div>
          <button type="button" onClick={open} disabled={stage !== "idle"} className="santa-cta">
            {stage === "idle" ? "🎁 Tap to open" : "Unwrapping…"}
          </button>
          <p className="mt-4 text-sm text-white/60">Open it somewhere private. Keep it a secret!</p>
          {error && <p role="alert" className="mt-4 rounded-xl bg-red-500/20 px-4 py-3 text-sm text-white">{error}</p>}
        </>
      )}

      {showName && (
        <div className="relative" style={{ perspective: 900 }}>
          {confetti.slice(0, 40).map((c, i) => (
            <span key={i} className="confetti" style={{ top: "20%", background: c.color, width: c.w, animationDelay: `${c.delay + 0.1}s`, ["--cx" as string]: `${c.cx * 0.9}px`, ["--cy" as string]: `${Math.abs(c.cy) + 200}px`, ["--cr" as string]: `${c.cr}deg` }} />
          ))}
          <div className="reveal-card santa-glass relative overflow-hidden px-6 py-10">
            <span className="sparkle left-6 top-6 text-2xl">✦</span>
            <span className="sparkle right-8 top-12 text-xl" style={{ animationDelay: ".5s" }}>✦</span>
            <span className="sparkle left-10 bottom-10 text-lg" style={{ animationDelay: "1s" }}>✦</span>
            <span className="sparkle right-6 bottom-6 text-2xl" style={{ animationDelay: ".8s" }}>✦</span>
            <p className="text-xs font-semibold tracking-[0.3em] text-[#ffd166] uppercase">You are the Secret Santa for</p>
            <h2 ref={heading} tabIndex={-1} aria-label={who.name} className="santa-name mt-4 font-serif text-5xl leading-tight break-words outline-none sm:text-6xl">
              {[...who.name].map((ch, i) => (
                <span key={i} aria-hidden="true" className="reveal-letter" style={{ animationDelay: `${0.35 + i * 0.05}s` }}>{ch === " " ? "\u00A0" : ch}</span>
              ))}
            </h2>
            {who.department && <p className="fade-up mt-2 text-white/75" style={{ animationDelay: "1s" }}>{who.department}</p>}
            <p className="fade-up mt-6 text-lg" style={{ animationDelay: "1.4s" }}>🤫 Shh… keep it a secret!</p>
          </div>
          <button type="button" onClick={() => setStage("hidden")} className="mt-6 min-h-11 rounded-full border border-white/25 px-5 text-sm text-white/85 hover:bg-white/10">Hide name</button>
        </div>
      )}

      {stage === "hidden" && who && (
        <div className="santa-glass px-6 py-10">
          <p className="text-4xl" aria-hidden="true">🎁</p>
          <h2 className="mt-3 font-serif text-2xl">Name hidden</h2>
          <button type="button" onClick={() => setStage("shown")} className="santa-cta mt-6">Show my match</button>
        </div>
      )}
    </div>
  );
}
