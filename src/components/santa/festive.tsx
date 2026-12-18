import { BrandMark } from "@/components/brand";

const COMPANY = process.env.COMPANY_NAME ?? "EzyHelpers";

/** Deterministic 0..1 values so server and browser render the same snow. */
const rnd = (i: number, salt: number) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

export function Snow({ count = 36 }: { count?: number }) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => {
        const size = 3 + rnd(i, 1) * 6;
        return (
          <span key={i} className="santa-flake" style={{
            left: `${rnd(i, 2) * 100}%`, width: size, height: size, opacity: 0.35 + rnd(i, 3) * 0.6,
            animationDuration: `${7 + rnd(i, 4) * 9}s`, animationDelay: `${-rnd(i, 5) * 16}s`,
            ["--drift" as string]: `${(rnd(i, 6) - 0.5) * 80}px`,
          }} />
        );
      })}
    </div>
  );
}

const BULBS = ["#ff5a6e", "#ffd166", "#7bdff2", "#b9fbc0", "#ffb3c6"];

export function Lights() {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 h-10 overflow-hidden" aria-hidden="true">
      <svg className="absolute inset-x-0 top-0 h-6 w-full" preserveAspectRatio="none" viewBox="0 0 100 10">
        <path d="M0 2 Q 12.5 9 25 2 T 50 2 T 75 2 T 100 2" fill="none" stroke="#0a1f19" strokeWidth="0.6" />
      </svg>
      <div className="absolute inset-x-0 top-1 flex justify-around">
        {Array.from({ length: 14 }, (_, i) => (
          <span key={i} className="santa-bulb" style={{ background: BULBS[i % BULBS.length], color: BULBS[i % BULBS.length], marginTop: i % 2 ? 10 : 4, animationDelay: `${(i % 5) * 0.35}s` }} />
        ))}
      </div>
    </div>
  );
}

/** Dark evergreen night sky with snow and string lights, for the group link and the reveal. */
export function FestiveShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-[radial-gradient(120%_80%_at_50%_0%,#1f5a49_0%,#103D32_45%,#07241c_100%)] text-white">
      <Snow />
      <Lights />
      <header className="relative mx-auto flex max-w-xl items-center gap-3 px-5 pt-12">
        <span className="rounded-xl bg-white p-1 shadow-lg shadow-black/20"><BrandMark size={30} /></span>
        <span className="text-sm font-semibold tracking-wide text-white/90">{COMPANY} Secret Santa</span>
      </header>
      <main className="relative mx-auto max-w-xl px-5 pt-6 pb-[calc(3rem+env(safe-area-inset-bottom))]">{children}</main>
    </div>
  );
}

/** Event title block used on the festive pages. */
export function FestiveTitle({ name, facts }: { name: string; facts: string[] }) {
  return (
    <div className="text-center">
      <p className="text-xs font-semibold tracking-[0.3em] text-[#ffd166] uppercase">Ho ho ho</p>
      <h1 className="santa-foil mt-2 font-serif text-4xl leading-tight sm:text-5xl">{name}</h1>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {facts.filter(Boolean).map((f) => (
          <span key={f} className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-sm text-white/90 backdrop-blur">{f}</span>
        ))}
      </div>
    </div>
  );
}

/** The quieter cream "paper" look used by the full personal page. */
export function PaperShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#FFFAF1] text-[#103D32]">
      <header className="bg-[#103D32]">
        <div className="mx-auto flex max-w-xl items-center gap-3 px-4 py-3">
          <span className="rounded-lg bg-white p-1"><BrandMark size={28} /></span>
          <span className="font-semibold text-white">{COMPANY} Secret Santa</span>
        </div>
        <div className="h-1 bg-[#A3213B]" aria-hidden="true" />
      </header>
      <main className="mx-auto max-w-xl px-4 pt-6 pb-[calc(2rem+env(safe-area-inset-bottom))]">{children}</main>
    </div>
  );
}
