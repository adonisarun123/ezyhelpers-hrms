import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { db, schema } from "@/db";
import { SubmitButton } from "@/components/submit-button";
import { FestiveShell, FestiveTitle } from "@/components/santa/festive";
import { NamePicker } from "@/components/santa/name-picker";
import { deviceCookie, eventFromToken, fromToken } from "@/lib/santa/service";
import { istDateTime, rupeeRange } from "@/lib/santa/text";
import { claimName, forgetDevice, unlockName } from "../../actions";

/**
 * The one link HR posts in the office WhatsApp group. Each person taps their
 * own name and sets a 4-digit PIN; from then on the name is theirs. In the
 * normal mode names can only be picked before the draw; in simple mode the
 * draw happens first and people pick their name to see their match.
 */
export default async function SharedSantaPage({ params, searchParams }: PageProps<"/santa/e/[token]">) {
  const { token } = await params;
  const sp = await searchParams;
  const e = await eventFromToken(token);
  if (!e) {
    return <FestiveShell><Glass><h1 className="font-serif text-3xl">This link doesn&apos;t work</h1><p className="mt-2 text-white/75">Please ask HR for the Secret Santa link again.</p></Glass></FestiveShell>;
  }
  const facts = [`🎁 ${rupeeRange(e.budgetMin, e.budgetMax)}`, e.exchangeAt ? `🎄 ${istDateTime(e.exchangeAt)}` : "", e.place ? `📍 ${e.place}` : ""];
  const title = <FestiveTitle name={e.name} facts={facts} />;
  const error = typeof sp.error === "string" ? sp.error : null;

  if (e.status === "cancelled" || e.status === "closed") {
    return <FestiveShell>{title}<Glass className="mt-8 text-center"><p className="text-lg">{e.status === "closed" ? "This Secret Santa has finished. Thank you for taking part! 🎄" : "This Secret Santa has been cancelled."}</p></Glass></FestiveShell>;
  }

  const P = schema.santaParticipants;
  const people = await db.select({ id: P.id, name: P.name, rsvp: P.rsvp, claimedAt: P.claimedAt })
    .from(P).where(eq(P.eventId, e.id)).orderBy(asc(P.name));
  const listed = people.filter((p) => p.rsvp !== "removed" && (!e.simpleMode || p.rsvp !== "declined"));

  const saved = (await cookies()).get(deviceCookie(e.id))?.value;
  const me = saved ? await fromToken(saved) : null;
  const mine = me && me.event.id === e.id && me.p.rsvp !== "removed" ? me.p : null;

  const drawn = e.status === "drawn";
  const canClaim = e.simpleMode || !drawn;
  const pickId = Number(sp.pick);
  const picked = Number.isInteger(pickId) ? listed.find((p) => p.id === pickId) : undefined;

  if (picked) {
    return (
      <FestiveShell>
        {title}
        <Glass className="fade-up mt-8">
          {error && <p role="alert" className="mb-4 rounded-xl bg-red-500/25 px-4 py-3 text-sm">{error}</p>}
          {picked.claimedAt ? (
            <form action={unlockName.bind(null, token, picked.id)} className="space-y-5 text-center">
              <p className="text-5xl" aria-hidden="true">🔒</p>
              <h2 className="font-serif text-3xl">Welcome back, {picked.name.split(" ")[0]}</h2>
              <p className="text-white/75">Enter the 4-digit PIN you chose.</p>
              <label htmlFor="pin" className="sr-only">Your PIN</label>
              <input id="pin" name="pin" className="santa-pin mx-auto max-w-56" inputMode="numeric" pattern="\d{4}" maxLength={4} autoComplete="off" required autoFocus />
              <SubmitButton className="santa-cta w-full" pendingText="Checking…">Open my gift</SubmitButton>
              <p className="text-xs text-white/55">Forgot it, or this wasn&apos;t you? Tell HR and they&apos;ll reset it.</p>
            </form>
          ) : !canClaim ? (
            <div className="text-center">
              <h2 className="font-serif text-3xl">Names are already drawn</h2>
              <p className="mt-2 text-white/75">This name wasn&apos;t picked before the draw. Please ask HR to send you your personal link.</p>
            </div>
          ) : (
            <form action={claimName.bind(null, token, picked.id)} className="space-y-5 text-center">
              <p className="text-5xl" aria-hidden="true">🎅</p>
              <h2 className="font-serif text-3xl">Hi {picked.name}!</h2>
              <p className="text-white/75">Choose a 4-digit PIN so only you can open your gift. You&apos;ll need it if you come back.</p>
              <div>
                <label htmlFor="pin" className="mb-2 block text-sm text-white/70">Your PIN</label>
                <input id="pin" name="pin" className="santa-pin mx-auto max-w-56" inputMode="numeric" pattern="\d{4}" maxLength={4} autoComplete="off" required autoFocus />
              </div>
              <label className="flex items-start gap-3 rounded-2xl bg-white/5 p-3 text-left text-sm">
                <input type="checkbox" name="me" required className="mt-0.5 h-5 w-5 shrink-0 accent-[#e03a52]" />
                <span>Yes, I am <b>{picked.name}</b>. HR can see if someone picks the wrong name.</span>
              </label>
              <SubmitButton className="santa-cta w-full" pendingText="Wrapping up…">{drawn ? "🎁 Show me my gift" : "That's me"}</SubmitButton>
            </form>
          )}
        </Glass>
        <div className="mt-6 text-center"><Link href={`/santa/e/${token}`} className="inline-block min-h-11 py-2 text-white/80 underline underline-offset-4">← Not you? Back to all names</Link></div>
      </FestiveShell>
    );
  }

  return (
    <FestiveShell>
      {title}
      {error && <p role="alert" className="mt-6 rounded-xl bg-red-500/25 px-4 py-3 text-sm">{error}</p>}
      {mine && (
        <Glass className="fade-up mt-8 flex flex-wrap items-center justify-between gap-4">
          <div><p className="text-sm text-white/65">On this phone you&apos;re</p><p className="font-serif text-2xl">{mine.name}</p></div>
          <div className="flex items-center gap-3">
            <Link href={`/santa/${saved}`} className="santa-cta !min-h-12 !px-6 !text-base">Open my gift</Link>
            <form action={forgetDevice.bind(null, token)}><SubmitButton className="text-sm text-white/60 underline underline-offset-2">Not me</SubmitButton></form>
          </div>
        </Glass>
      )}
      <section className="mt-8">
        <h2 className="text-center font-serif text-2xl">Who are you?</h2>
        <p className="mx-auto mt-1 mb-5 max-w-sm text-center text-sm text-white/70">
          {e.simpleMode
            ? drawn ? "Tap your own name to unwrap your Secret Santa match." : "Names are being drawn. Tap your name now and come back soon to unwrap your match."
            : drawn ? "Tap your name and enter your PIN to see who you're buying for." : "Tap your own name. You'll set a PIN so nobody else can open your gift."}
        </p>
        <NamePicker token={token} people={listed.map((p) => ({ id: p.id, name: p.name, claimed: !!p.claimedAt }))} canClaim={canClaim} />
      </section>
    </FestiveShell>
  );
}

function Glass({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`santa-glass p-6 ${className}`}>{children}</div>;
}
