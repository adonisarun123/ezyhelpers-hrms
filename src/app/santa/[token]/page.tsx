import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { SubmitButton } from "@/components/submit-button";
import { GiftReveal } from "@/components/santa/gift-reveal";
import { WishlistForm } from "@/components/santa/wishlist-form";
import { FestiveReveal } from "@/components/santa/festive-reveal";
import { FestiveShell, FestiveTitle, PaperShell } from "@/components/santa/festive";
import { fromToken } from "@/lib/santa/service";
import { ageMs, FORMATS, istDateTime, rupeeRange } from "@/lib/santa/text";
import { respond, reveal, saveWishlist, setGift, setReceived } from "../actions";

const UNDO_MS = 10 * 60_000;

/**
 * An employee's private Secret Santa page. Opening it changes nothing: every
 * reply and the reveal are button presses (POST), so link previews in
 * WhatsApp or email can't act for the person.
 */
export default async function SantaPage(props: PageProps<"/santa/[token]">) {
  const { token } = await props.params;
  const found = await fromToken(token);
  if (found?.event.simpleMode) return <SimplePage token={token} found={found} />;
  return <PaperShell>{await FullPage(props)}</PaperShell>;
}

async function FullPage({ params, searchParams }: PageProps<"/santa/[token]">) {
  const { token } = await params;
  const sp = await searchParams;
  const found = await fromToken(token);
  if (!found) {
    return (
      <Card>
        <h1 className="font-serif text-2xl">This link doesn&apos;t work</h1>
        <p className="mt-2 text-slate-600">It may be old or mistyped. Ask HR to send your Secret Santa link again.</p>
      </Card>
    );
  }
  const { p, event: e } = found;
  const A = schema.santaAssignments;
  const [giving] = await db.select().from(A).where(and(eq(A.eventId, e.id), eq(A.giverId, p.id), eq(A.active, true)));
  const [getting] = await db.select().from(A).where(and(eq(A.eventId, e.id), eq(A.recipientId, p.id), eq(A.active, true)));
  const budget = rupeeRange(e.budgetMin, e.budgetMax);
  const closed = !!e.rsvpDeadline && ageMs(e.rsvpDeadline) > 0;
  const first = p.name.split(" ")[0];

  const summary = (
    <div className="mb-5">
      <p className="text-sm font-medium text-[#A3213B]">Hi {first}</p>
      <h1 className="font-serif text-3xl leading-tight">{e.name}</h1>
      <div className="mt-1 h-1 w-16 rounded-full bg-[#A3213B]" aria-hidden="true" />
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <Fact label="Budget">{budget}</Fact>
        {e.exchangeAt && <Fact label="Gift exchange">{istDateTime(e.exchangeAt)}</Fact>}
        <Fact label="Where">{[FORMATS[e.format as keyof typeof FORMATS], e.place].filter(Boolean).join(" · ")}</Fact>
        {e.rsvpDeadline && e.status === "open" && <Fact label="Reply by">{istDateTime(e.rsvpDeadline)}</Fact>}
      </dl>
      {e.instructions && <p className="mt-4 rounded-xl bg-white/70 p-3 text-sm whitespace-pre-line text-slate-700">{e.instructions}</p>}
    </div>
  );

  if (e.status === "cancelled") return <Card>{summary}<p className="text-slate-700">This Secret Santa has been cancelled. Nothing more to do. If you&apos;d already bought a gift, please talk to HR.</p></Card>;
  if (p.rsvp === "removed") return <Card>{summary}<p className="text-slate-700">You&apos;re no longer part of this exchange. If that&apos;s a mistake, please talk to HR.</p></Card>;
  if (e.status === "closed") return <Card>{summary}<p className="text-slate-700">This Secret Santa has finished. Thank you for taking part! 🎄</p></Card>;

  const wishlist = (
    <section className="mt-6 rounded-2xl border border-[#e8dcc4] bg-white/60 p-4">
      <WishlistForm action={saveWishlist.bind(null, token)} ideas={p.wishlist} likes={p.likes} avoid={p.avoid} dietary={p.dietary} deliveryNote={p.deliveryNote} />
    </section>
  );
  const privacy = (
    <details className="mt-6 text-sm text-slate-600">
      <summary className="cursor-pointer font-medium text-[#103D32]">Who sees what?</summary>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>Your Secret Santa sees your name{e.showDepartment ? ", department" : ""} and your wishlist and notes.</li>
        <li>HR sees whether you joined and how the exchange is going, but not your wishlist and not who gives to whom.</li>
        <li>This link is only for you. Please don&apos;t forward it.</li>
        <li>HR deletes the event&apos;s replies, wishlists and draw after the exchange.</li>
      </ul>
    </details>
  );

  // ---- Before the draw --------------------------------------------------------
  if (e.status === "open") {
    return (
      <div>
        <Flash ok={sp.ok} error={sp.error} />
        {summary}
        {p.rsvp === "pending" && (
          <Card>
            <h2 className="font-serif text-2xl">Would you like to join?</h2>
            <p className="mt-1 text-sm text-slate-600">You&apos;ll buy a gift for one colleague, and one colleague will buy for you. It&apos;s optional, and you don&apos;t need to give a reason.</p>
            {closed ? <p className="mt-4 text-sm font-medium">Replies have closed. Please ask HR if you&apos;d still like to join.</p> : (
              <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                <form action={respond.bind(null, token, "joined")}><SubmitButton className="santa-btn w-full sm:w-auto" pendingText="Saving…">Yes, count me in</SubmitButton></form>
                <form action={respond.bind(null, token, "declined")}><SubmitButton className="santa-btn-quiet w-full sm:w-auto" pendingText="Saving…">No thanks</SubmitButton></form>
              </div>
            )}
          </Card>
        )}
        {p.rsvp === "joined" && (
          <>
            <Card>
              <h2 className="font-serif text-2xl">You&apos;re in 🎄</h2>
              <p className="mt-1 text-sm text-slate-600">We&apos;ll let you know when names are drawn. Then come back to this link to see who you&apos;re buying for.</p>
              {!closed && <form action={respond.bind(null, token, "declined")} className="mt-3"><SubmitButton className="text-sm text-slate-500 underline underline-offset-2" confirm="Leave the Secret Santa?">Changed your mind? Leave</SubmitButton></form>}
            </Card>
            {wishlist}
          </>
        )}
        {p.rsvp === "declined" && (
          <Card>
            <h2 className="font-serif text-2xl">You&apos;re not taking part</h2>
            <p className="mt-1 text-sm text-slate-600">No problem. {closed ? "Replies have closed." : "You can still join until replies close."}</p>
            {!closed && <form action={respond.bind(null, token, "joined")} className="mt-4"><SubmitButton className="santa-btn" pendingText="Saving…">Join after all</SubmitButton></form>}
          </Card>
        )}
        {privacy}
      </div>
    );
  }

  // ---- After the draw ---------------------------------------------------------
  if (!giving) {
    return (
      <div>
        <Flash ok={sp.ok} error={sp.error} />
        {summary}
        <Card>
          {p.rsvp === "joined" ? (
            <>
              <h2 className="font-serif text-2xl">Waiting for a spot</h2>
              <p className="mt-1 text-sm text-slate-600">Names were already drawn when you joined. HR will fit you in if they can. Check this link again later. Meanwhile, add your wishlist.</p>
            </>
          ) : (
            <>
              <h2 className="font-serif text-2xl">Names have been drawn</h2>
              <p className="mt-1 text-sm text-slate-600">You weren&apos;t in this draw. If you&apos;d still like to take part, ask and HR will try to fit you in.</p>
              <form action={respond.bind(null, token, "joined")} className="mt-4"><SubmitButton className="santa-btn" pendingText="Sending…">Ask to join</SubmitButton></form>
            </>
          )}
        </Card>
        {p.rsvp === "joined" && wishlist}
      </div>
    );
  }

  const undoable = !!getting?.receivedAt && ageMs(getting.receivedAt) < UNDO_MS;
  return (
    <div>
      <Flash ok={sp.ok} error={sp.error} />
      {summary}
      {giving.changedAt && !giving.openedAt && (
        <p role="status" className="mb-4 rounded-xl border border-[#C49142]/50 bg-[#C49142]/10 p-3 text-sm">Your person has changed since you last looked. Please open your tag again before buying.</p>
      )}
      <GiftReveal reveal={reveal.bind(null, token)} openedBefore={!!giving.openedAt} budget={budget} />

      <section className="mt-6 grid gap-4 sm:grid-cols-2">
        <Card>
          <h2 className="text-sm font-semibold">Gift I&apos;m giving</h2>
          <p className="mt-1 text-lg font-serif">{{ none: "Not bought yet", purchased: "Bought", handed_over: "Handed over ✓" }[giving.giftStatus] ?? giving.giftStatus}</p>
          <div className="mt-3 flex flex-col gap-2">
            {giving.giftStatus === "none" && <form action={setGift.bind(null, token, "purchased")}><SubmitButton className="santa-btn w-full" pendingText="Saving…">I&apos;ve bought it</SubmitButton></form>}
            {giving.giftStatus !== "handed_over" && <form action={setGift.bind(null, token, "handed_over")}><SubmitButton className={giving.giftStatus === "none" ? "santa-btn-quiet w-full" : "santa-btn w-full"} pendingText="Saving…">I&apos;ve handed it over</SubmitButton></form>}
            {giving.giftStatus !== "none" && <form action={setGift.bind(null, token, "none")}><SubmitButton className="text-sm text-slate-500 underline underline-offset-2" confirm="Mark your gift as not bought yet?">Undo</SubmitButton></form>}
          </div>
        </Card>
        <Card>
          <h2 className="text-sm font-semibold">Gift I&apos;m getting</h2>
          <p className="mt-1 text-lg font-serif">{getting?.receivedAt ? "Received ✓" : "Not received yet"}</p>
          <div className="mt-3">
            {getting && !getting.receivedAt && <form action={setReceived.bind(null, token, true)}><SubmitButton className="santa-btn w-full" pendingText="Saving…">I got my gift</SubmitButton></form>}
            {undoable && <form action={setReceived.bind(null, token, false)}><SubmitButton className="text-sm text-slate-500 underline underline-offset-2">Undo</SubmitButton></form>}
            {getting?.receivedAt && !undoable && <p className="text-sm text-slate-600">Something wrong? Talk to HR.</p>}
          </div>
        </Card>
      </section>

      <details className="mt-6 rounded-2xl border border-[#e8dcc4] bg-white/60 p-4">
        <summary className="cursor-pointer font-medium">Edit my own wishlist</summary>
        <div className="mt-4"><WishlistForm action={saveWishlist.bind(null, token)} ideas={p.wishlist} likes={p.likes} avoid={p.avoid} dietary={p.dietary} deliveryNote={p.deliveryNote} /></div>
      </details>
      {privacy}
    </div>
  );
}

type Found = NonNullable<Awaited<ReturnType<typeof fromToken>>>;

/** Simple mode: no replies, no wishlists. Just the big gift and the name. */
async function SimplePage({ token, found }: { token: string; found: Found }) {
  const { p, event: e } = found;
  const A = schema.santaAssignments;
  const [giving] = e.status === "drawn"
    ? await db.select().from(A).where(and(eq(A.eventId, e.id), eq(A.giverId, p.id), eq(A.active, true)))
    : [];
  const facts = [`🎁 ${rupeeRange(e.budgetMin, e.budgetMax)}`, e.exchangeAt ? `🎄 ${istDateTime(e.exchangeAt)}` : "", e.place ? `📍 ${e.place}` : ""];
  const first = p.name.split(" ")[0];
  const note = (title: string, body: string) => (
    <div className="mt-8 rounded-3xl border border-white/15 bg-white/10 p-6 text-center backdrop-blur fade-up">
      <h2 className="font-serif text-2xl">{title}</h2>
      <p className="mt-2 text-white/80">{body}</p>
    </div>
  );
  let body: React.ReactNode;
  if (e.status === "cancelled") body = note("This Secret Santa was cancelled", "Nothing more to do. Please talk to HR if you have any questions.");
  else if (p.rsvp === "removed") body = note("You're not on the list", "If that's a mistake, please talk to HR.");
  else if (e.status === "closed") body = note("That's a wrap! 🎄", "Thank you for taking part.");
  else if (e.status === "open") body = note(`Hi ${first}, you're in! 🎄`, "Names haven't been drawn yet. Come back to this link soon to unwrap your match.");
  else if (!giving) body = note(`Hi ${first}`, "Names were drawn before you were added. HR will fit you in soon, so check back later.");
  else body = <FestiveReveal reveal={reveal.bind(null, token)} firstName={first} openedBefore={!!giving.openedAt} />;
  return (
    <FestiveShell>
      <FestiveTitle name={e.name} facts={facts} />
      {body}
    </FestiveShell>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl border border-[#e8dcc4] bg-white p-5 shadow-sm">{children}</div>;
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-white/70 px-3 py-2">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="font-medium break-words">{children || "—"}</dd>
    </div>
  );
}
