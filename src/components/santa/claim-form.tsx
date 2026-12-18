"use client";
import { useRef, useState } from "react";
import { SubmitButton } from "@/components/submit-button";

/**
 * Picking a name on the group link, in two steps: email and PIN first, then a
 * clear "are you really …?" check before the name is locked to this person.
 */
export function ClaimForm({ action, name, drawn }: { action: (fd: FormData) => void; name: string; drawn: boolean }) {
  const [step, setStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const first = name.split(" ")[0];

  const next = (e: React.MouseEvent) => {
    e.preventDefault();
    if (form.current?.reportValidity()) setStep(2);
  };

  return (
    <form ref={form} action={action} className="space-y-5 text-center">
      <input type="hidden" name="confirm" value={step === 2 ? "yes" : ""} />
      <div hidden={step !== 1} className="space-y-5">
        <p className="text-5xl" aria-hidden="true">🎅</p>
        <h2 className="font-serif text-3xl">Hi {name}!</h2>
        <p className="text-white/75">Enter your email and choose a 4-digit PIN so only you can open your gift.</p>
        <div className="text-left">
          <label htmlFor="email" className="mb-2 block text-sm text-white/70">Your email</label>
          <input id="email" name="email" type="email" required maxLength={200} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-2xl border border-white/20 bg-white/95 px-4 py-3 text-base text-[#103D32] outline-none placeholder:text-slate-500 focus:ring-4 focus:ring-[#ffd166]/50" placeholder="you@example.com" />
        </div>
        <div>
          <label htmlFor="pin" className="mb-2 block text-sm text-white/70">Your PIN (you&apos;ll need it if you come back)</label>
          <input id="pin" name="pin" className="santa-pin mx-auto max-w-56" inputMode="numeric" pattern="\d{4}" maxLength={4} autoComplete="off" required />
        </div>
        <button type="button" onClick={next} className="santa-cta w-full">Continue</button>
      </div>

      {step === 2 && (
        <div className="fade-up space-y-5">
          <p className="text-5xl" aria-hidden="true">🤔</p>
          <h2 className="font-serif text-3xl">Are you really {name}?</h2>
          <p className="text-white/80">Only pick your own name. If you take someone else&apos;s, you&apos;ll see their match and they won&apos;t be able to open it. HR can see who picked each name and the email used.</p>
          <p className="rounded-2xl bg-white/10 px-4 py-3 text-sm break-words">📧 {email}</p>
          <SubmitButton className="santa-cta w-full" pendingText="Wrapping up…">{drawn ? `🎁 Yes, I'm ${first}` : `Yes, I'm ${first}`}</SubmitButton>
          <button type="button" onClick={() => setStep(1)} className="min-h-11 text-white/75 underline underline-offset-4">No, go back</button>
        </div>
      )}
    </form>
  );
}
