import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { BrandMark, BrandWordmark } from "@/components/brand";
import { LinkedText } from "@/components/events/linked-text";
import { ReplyForm } from "@/components/events/reply-form";
import { CheckIcon } from "@/components/icons";
import { getSession } from "@/lib/auth";
import { dateTime, labelsFor, replyState, whenText } from "@/lib/events/rules";
import { audienceNames, deviceHash, eventFromToken, myReplies } from "@/lib/events/service";
import { sendReply } from "../actions";

/** Title and date only, so WhatsApp shows a useful preview card. */
export async function generateMetadata({ params }: PageProps<"/e/[token]">): Promise<Metadata> {
  const e = await eventFromToken((await params).token);
  const title = e?.title ?? "Event";
  const description = e ? [whenText(e), e.place].filter(Boolean).join(" · ") || "Tap to reply" : "This link doesn't work";
  return { title, description, robots: { index: false, follow: false, nocache: true }, referrer: "no-referrer", openGraph: { title, description } };
}

export default async function EventLinkPage({ params, searchParams }: PageProps<"/e/[token]">) {
  const { token } = await params;
  const sp = await searchParams;
  const e = await eventFromToken(token);
  if (!e) {
    return <Shell><h1 className="text-2xl font-semibold">This link doesn&apos;t work</h1><p className="mt-2 text-slate-600">HR may have made a new one. Please ask them for the latest link.</p></Shell>;
  }

  const [session, device] = await Promise.all([getSession(), deviceHash()]);
  const [people, mine, replied] = await Promise.all([
    audienceNames(e),
    myReplies(e.id, device, session?.employeeId ?? null),
    db.select({ id: schema.companyEventResponses.employeeId }).from(schema.companyEventResponses).where(eq(schema.companyEventResponses.eventId, e.id)),
  ]);
  const state = replyState(e);
  const here = `/e/${token}`;
  const editing = state === "open" ? mine.find((r) => String(r.id) === sp.edit) : undefined;
  const me = session?.employeeId && !mine.some((r) => r.employeeId === session.employeeId) ? people.find((p) => p.id === session.employeeId) : undefined;
  const another = sp.new === "1";
  const showForm = state === "open" && (!!editing || !mine.length || another);
  const taken = new Set(replied.map((r) => r.id));
  const fixed = editing ? { who: { reply: editing.id }, name: editing.name } : me && !another ? { who: { employee: me.id }, name: me.name } : undefined;
  const when = whenText(e);

  return (
    <Shell>
      {state === "cancelled" && <p className="mb-5 rounded-xl bg-red-50 px-4 py-3 font-medium text-red-800">This event has been cancelled.</p>}
      <h1 className={`text-3xl leading-tight font-semibold tracking-tight text-balance text-brand-900 ${state === "cancelled" ? "line-through decoration-2" : ""}`}>{e.title}</h1>
      {(when || e.place) && (
        <dl className="mt-4 space-y-1 text-base">
          {when && <div className="flex gap-3"><dt className="w-14 shrink-0 text-slate-500">When</dt><dd className="font-medium">{when}</dd></div>}
          {e.place && <div className="flex gap-3"><dt className="w-14 shrink-0 text-slate-500">Where</dt><dd className="min-w-0 font-medium"><LinkedText text={e.place} /></dd></div>}
        </dl>
      )}
      {e.details && <p className="mt-5 text-base leading-relaxed whitespace-pre-line text-slate-700"><LinkedText text={e.details} /></p>}

      {state !== "cancelled" && (
        <section className="mt-8 border-t border-slate-200 pt-6">
          {!showForm && mine.length > 0 && (
            <div className="space-y-4">
              {sp.done && state === "open" && (
                <p role="status" className="flex items-center gap-2 text-lg font-semibold text-emerald-800"><CheckIcon className="h-6 w-6" /> Thank you, HR has your reply.</p>
              )}
              {mine.map((r) => (
                <div key={r.id} className="flex items-start justify-between gap-4 rounded-xl bg-brand-50 px-4 py-3">
                  <div className="min-w-0"><p className="text-sm text-slate-600">{r.name}</p><p className="font-semibold text-slate-900">{labelsFor(e.choices, r.choiceIds)}</p>
                    {r.comment && <p className="mt-1 text-sm break-words whitespace-pre-line text-slate-600">{r.comment}</p>}</div>
                  {state === "open" && <Link href={`${here}?edit=${r.id}`} className="-my-1 py-2 font-medium text-brand-700 underline underline-offset-2">Change</Link>}
                </div>
              ))}
              {state === "open" && <Link href={`${here}?new=1`} className="inline-block py-2 text-brand-700 underline underline-offset-2">Reply for someone else on this phone</Link>}
            </div>
          )}
          {showForm && (
            <>
              <ReplyForm key={editing?.id ?? (another ? "new" : "first")} send={sendReply.bind(null, token)} choices={e.choices} multiple={e.allowMultiple} prompt={e.commentPrompt}
                people={fixed ? [] : people.map((p) => ({ ...p, replied: taken.has(p.id) }))} fixed={fixed}
                initial={editing ? { choices: editing.choiceIds, comment: editing.comment ?? "" } : undefined} />
              {e.repliesCloseAt && <p className="mt-2 text-center text-sm text-slate-500">Replies close {dateTime(e.repliesCloseAt)}.</p>}
              {(mine.length > 0 || (fixed && !editing)) && (
                <p className="mt-4 text-center"><Link href={mine.length ? here : `${here}?new=1`} className="inline-block py-2 text-brand-700 underline underline-offset-2">{mine.length ? "Back" : "Not you?"}</Link></p>
              )}
            </>
          )}
          {state === "closed" && <p className="mt-4 text-slate-600">Replies are closed. Please talk to HR if something has changed.</p>}
        </section>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-white sm:bg-transparent">
      <header className="bg-brand-800">
        <div className="mx-auto flex max-w-xl items-center gap-3 px-5 py-4"><BrandMark size={36} /><BrandWordmark className="text-lg" /></div>
      </header>
      <main className="mx-auto max-w-xl px-5 py-8 sm:my-8 sm:rounded-2xl sm:border sm:border-slate-200 sm:bg-white sm:px-8">{children}</main>
    </div>
  );
}
