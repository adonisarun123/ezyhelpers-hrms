import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { SubmitButton } from "@/components/submit-button";
import { deviceCookie, eventFromToken, fromToken } from "@/lib/santa/service";
import { istDateTime, rupeeRange } from "@/lib/santa/text";
import { claimName, forgetDevice, unlockName } from "../../actions";

/**
 * The one link HR posts in the office WhatsApp group. Each person taps their
 * own name and sets a 4-digit PIN; from then on the name is theirs. Names can
 * only be picked before the draw, so nobody can grab a colleague's gift tag.
 */
export default async function SharedSantaPage({ params, searchParams }: PageProps<"/santa/e/[token]">) {
  const { token } = await params;
  const sp = await searchParams;
  const e = await eventFromToken(token);
  if (!e) {
    return <Card><h1 className="font-serif text-2xl">This link doesn&apos;t work</h1><p className="mt-2 text-slate-600">Please ask HR for the Secret Santa link again.</p></Card>;
  }
  const head = (
    <div className="mb-5">
      <h1 className="font-serif text-3xl leading-tight">{e.name}</h1>
      <div className="mt-1 h-1 w-16 rounded-full bg-[#A3213B]" aria-hidden="true" />
      <p className="mt-3 text-sm text-slate-600">Budget {rupeeRange(e.budgetMin, e.budgetMax)}{e.exchangeAt ? ` · Exchange ${istDateTime(e.exchangeAt)}` : ""}</p>
    </div>
  );
  if (e.status === "cancelled") return <div>{head}<Card><p>This Secret Santa has been cancelled.</p></Card></div>;
  if (e.status === "closed") return <div>{head}<Card><p>This Secret Santa has finished. Thank you for taking part! 🎄</p></Card></div>;

  const people = await db.select({ id: schema.santaParticipants.id, name: schema.santaParticipants.name, rsvp: schema.santaParticipants.rsvp, claimedAt: schema.santaParticipants.claimedAt })
    .from(schema.santaParticipants).where(eq(schema.santaParticipants.eventId, e.id)).orderBy(asc(schema.santaParticipants.name));
  const listed = people.filter((p) => p.rsvp !== "removed");

  // Already picked a name on this phone?
  const saved = (await cookies()).get(deviceCookie(e.id))?.value;
  const me = saved ? await fromToken(saved) : null;
  const mine = me && me.event.id === e.id && me.p.rsvp !== "removed" ? me.p : null;

  const pickId = Number(sp.pick);
  const picked = Number.isInteger(pickId) ? listed.find((p) => p.id === pickId) : undefined;
  const drawn = e.status === "drawn";

  if (picked) {
    return (
      <div>
        {head}
        <Flash error={sp.error} />
        <Card>
          {picked.claimedAt ? (
            <form action={unlockName.bind(null, token, picked.id)} className="space-y-4">
              <h2 className="font-serif text-2xl">Welcome back, {picked.name.split(" ")[0]}</h2>
              <p className="text-sm text-slate-600">Enter the 4-digit PIN you chose.</p>
              <div><label className="santa-label" htmlFor="pin">Your PIN</label>
                <input id="pin" name="pin" className="santa-input max-w-40 text-center text-2xl tracking-[0.5em]" inputMode="numeric" pattern="\d{4}" maxLength={4} autoComplete="off" required autoFocus /></div>
              <SubmitButton className="santa-btn" pendingText="Checking…">Open my page</SubmitButton>
              <p className="text-xs text-slate-500">Forgot it? Ask HR to reset your PIN.</p>
            </form>
          ) : drawn ? (
            <>
              <h2 className="font-serif text-2xl">Names are already drawn</h2>
              <p className="mt-1 text-sm text-slate-600">This name wasn&apos;t picked before the draw. Please ask HR to send you your personal link.</p>
            </>
          ) : (
            <form action={claimName.bind(null, token, picked.id)} className="space-y-4">
              <h2 className="font-serif text-2xl">Are you {picked.name}?</h2>
              <p className="text-sm text-slate-600">Choose a 4-digit PIN. You&apos;ll need it to come back here and see who you&apos;re buying for.</p>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="santa-label" htmlFor="pin">New PIN</label>
                  <input id="pin" name="pin" className="santa-input text-center text-2xl tracking-[0.4em]" inputMode="numeric" pattern="\d{4}" maxLength={4} autoComplete="off" required autoFocus /></div>
                <div><label className="santa-label" htmlFor="pin2">PIN again</label>
                  <input id="pin2" name="pin2" className="santa-input text-center text-2xl tracking-[0.4em]" inputMode="numeric" pattern="\d{4}" maxLength={4} autoComplete="off" required /></div>
              </div>
              <label className="flex items-start gap-3 text-sm">
                <input type="checkbox" name="me" required className="mt-1 h-5 w-5 accent-[#A3213B]" />
                <span>Yes, I am <b>{picked.name}</b>. HR can see if a name is picked by the wrong person.</span>
              </label>
              <SubmitButton className="santa-btn w-full sm:w-auto" pendingText="Saving…">That&apos;s me, continue</SubmitButton>
            </form>
          )}
        </Card>
        <Link href={`/santa/e/${token}`} className="mt-4 inline-block min-h-11 py-2 text-sm text-[#103D32] underline underline-offset-2">← Not you? Back to the list</Link>
      </div>
    );
  }

  return (
    <div>
      {head}
      <Flash error={sp.error} />
      {mine && (
        <div className="mb-5 rounded-2xl border border-[#e8dcc4] bg-white p-4">
          <p className="text-sm text-slate-600">On this phone you&apos;re</p>
          <p className="font-serif text-xl">{mine.name}</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Link href={`/santa/${saved}`} className="santa-btn">Continue</Link>
            <form action={forgetDevice.bind(null, token)}><SubmitButton className="text-sm text-slate-500 underline underline-offset-2">Not me</SubmitButton></form>
          </div>
        </div>
      )}
      <Card>
        <h2 className="font-serif text-2xl">Tap your name</h2>
        <p className="mt-1 text-sm text-slate-600">{drawn ? "Names are drawn. Tap your name and enter your PIN to see who you're buying for." : "Pick only your own name. You'll set a PIN so nobody else can open your page."}</p>
        <ul className="mt-4 divide-y divide-[#efe5d2]">
          {listed.map((p) => (
            <li key={p.id}>
              <Link href={`/santa/e/${token}?pick=${p.id}`} className="flex min-h-12 items-center justify-between gap-3 py-2 text-base hover:text-[#A3213B]">
                <span className="break-words">{p.name}</span>
                <span className="shrink-0 text-xs text-slate-500">{p.claimedAt ? "🔒 Enter PIN" : drawn ? "Ask HR" : "Tap to start →"}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-slate-500">Name missing? Tell HR.</p>
      </Card>
    </div>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl border border-[#e8dcc4] bg-white p-5 shadow-sm">{children}</div>;
}
