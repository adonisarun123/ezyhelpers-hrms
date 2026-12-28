"use server";
import { and, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { getSession } from "@/lib/auth";
import { checkPicked, MAX_COMMENT, nameKey, replyState } from "@/lib/events/rules";
import { audienceNames, ensureDevice, eventFromToken, myReplies } from "@/lib/events/service";
import { short } from "@/lib/santa/text";

const { companyEventResponses: R } = schema;
/** Typed names per event, so a leaked link can't fill HR's list. */
const MAX_GUESTS = 200;

export type ReplyInput = {
  /** A reply being changed, a person from the list, or a typed name. */
  who: { reply: number } | { employee: number } | { name: string };
  choices: string[];
  comment: string;
};

/**
 * Saves a reply from the shared link. Anyone with the link can answer for a
 * name that hasn't replied yet; after that only the same browser, that person
 * signed in, or HR can change it.
 */
export async function sendReply(token: string, input: ReplyInput): Promise<{ error: string }> {
  const e = await eventFromToken(token);
  if (!e) return { error: "This link no longer works. Please ask HR for the new one." };
  if (replyState(e) !== "open") return { error: "Replies have closed. Please talk to HR." };
  const picked = checkPicked(e, input?.choices);
  if (!picked.ok) return { error: picked.message };

  const session = await getSession();
  const device = await ensureDevice();
  const values = {
    choiceIds: picked.ids,
    comment: e.commentPrompt ? short(input.comment, MAX_COMMENT) : null,
    updatedAt: new Date(),
  };
  const mine = await myReplies(e.id, device, session?.employeeId ?? null);
  const who = input.who ?? {};
  const sourceFor = (employeeId: number | null) => (employeeId != null && employeeId === session?.employeeId ? "login" : "link");

  const change = async (r: (typeof mine)[number]) => {
    await db.update(R).set({ ...values, source: sourceFor(r.employeeId), deviceHash: device }).where(and(eq(R.id, r.id), eq(R.eventId, e.id)));
  };

  if ("reply" in who) {
    const r = mine.find((x) => x.id === who.reply);
    if (!r) return { error: "This reply can only be changed from the phone it was sent from. Please talk to HR." };
    await change(r);
  } else if ("employee" in who) {
    const person = (await audienceNames(e)).find((p) => p.id === who.employee);
    if (!person) return { error: "Please pick your name from the list." };
    const [added] = await db.insert(R)
      .values({ eventId: e.id, employeeId: person.id, name: person.name, deviceHash: device, source: sourceFor(person.id), ...values })
      .onConflictDoNothing().returning({ id: R.id });
    if (!added) {
      const own = mine.find((x) => x.employeeId === person.id);
      if (!own) return { error: `There's already a reply for ${person.name}. To change it, use the phone it was sent from or ask HR.` };
      await change(own);
    }
  } else {
    const name = short(String(who.name ?? "").replace(/\s+/g, " "), 80);
    if (!name || name.length < 2) return { error: "Please type your name." };
    const key = nameKey(name);
    if ((await audienceNames(e)).some((p) => nameKey(p.name) === key)) return { error: `${name} is on the list. Please pick it there.` };
    const guests = await db.select({ name: R.name }).from(R).where(and(eq(R.eventId, e.id), isNull(R.employeeId)));
    if (guests.some((g) => nameKey(g.name) === key)) return { error: `There's already a reply for ${name}. To change it, use the phone it was sent from or ask HR.` };
    if (guests.length >= MAX_GUESTS) return { error: "We can't take more names here. Please tell HR directly." };
    await db.insert(R).values({ eventId: e.id, name, deviceHash: device, ...values });
  }
  redirect(`/e/${encodeURIComponent(token)}?done=1`);
}
