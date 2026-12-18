"use server";
import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { fromToken } from "@/lib/santa/service";
import { ideasFromForm, short } from "@/lib/santa/text";

const { santaParticipants: P, santaAssignments: A } = schema;
const UNDO_MS = 10 * 60_000;

function back(token: string, kind: "ok" | "error", msg: string): never {
  redirect(`/santa/${encodeURIComponent(token)}?${kind}=${encodeURIComponent(msg)}`);
}

async function load(token: string) {
  const r = await fromToken(token);
  if (!r) redirect(`/santa/${encodeURIComponent(token)}`);
  if (r.p.rsvp === "removed") back(token, "error", "You're no longer part of this exchange.");
  await db.update(P).set({ lastSeenAt: new Date() }).where(eq(P.id, r.p.id));
  return r;
}

const repliesClosed = (e: { rsvpDeadline: Date | null }) => !!e.rsvpDeadline && e.rsvpDeadline.getTime() < Date.now();

/** Yes or no. After the draw, a yes asks HR to fit them in. */
export async function respond(token: string, choice: "joined" | "declined") {
  const { p, event } = await load(token);
  if (event.status === "open") {
    if (repliesClosed(event)) back(token, "error", "Replies have closed. Please ask HR if you'd like to change yours.");
    await db.update(P).set({ rsvp: choice, rsvpAt: new Date() }).where(eq(P.id, p.id));
    back(token, "ok", choice === "joined" ? "You're in! Add a few gift ideas so your Santa knows what you'd like." : "Got it, you're not taking part. You can change your mind until replies close.");
  }
  if (event.status === "drawn" && choice === "joined" && p.rsvp !== "joined") {
    await db.update(P).set({ rsvp: "joined", rsvpAt: new Date() }).where(eq(P.id, p.id));
    back(token, "ok", "Thanks! Names are already drawn, so HR will try to fit you in. Check this page again later.");
  }
  back(token, "error", event.status === "drawn" ? "Names are already drawn. Please talk to HR if you need to drop out." : "This exchange isn't taking replies.");
}

export async function saveWishlist(token: string, fd: FormData) {
  const { p, event } = await load(token);
  if (p.rsvp !== "joined" || (event.status !== "open" && event.status !== "drawn")) back(token, "error", "Your wishlist can't be changed now.");
  await db.update(P).set({
    wishlist: ideasFromForm(fd),
    likes: short(fd.get("likes"), 1000),
    avoid: short(fd.get("avoid"), 500),
    dietary: short(fd.get("dietary"), 300),
    deliveryNote: short(fd.get("deliveryNote"), 300),
    wishlistAt: new Date(),
  }).where(eq(P.id, p.id));
  back(token, "ok", "Wishlist saved. Only your Secret Santa sees it.");
}

export type Recipient = {
  name: string;
  department: string | null;
  ideas: Array<{ title: string; link?: string; note?: string }>;
  likes: string | null;
  avoid: string | null;
  dietary: string | null;
  deliveryNote: string | null;
};

/** Called by the gift box button (a POST, so link previews can't open a card). */
export async function reveal(token: string): Promise<{ ok: true; who: Recipient } | { ok: false; message: string }> {
  const r = await fromToken(token);
  if (!r || r.p.rsvp === "removed") return { ok: false, message: "This link no longer works." };
  if (r.event.status !== "drawn") return { ok: false, message: "Names aren't ready right now." };
  const [a] = await db.select().from(A).where(and(eq(A.eventId, r.event.id), eq(A.giverId, r.p.id), eq(A.active, true)));
  if (!a) return { ok: false, message: "You're not in the draw yet." };
  const q = await db.query.santaParticipants.findFirst({ where: eq(P.id, a.recipientId) });
  if (!q) return { ok: false, message: "Something went wrong. Please try again." };
  const now = new Date();
  await db.update(P).set({ lastSeenAt: now }).where(eq(P.id, r.p.id));
  if (!a.openedAt) await db.update(A).set({ openedAt: now }).where(eq(A.id, a.id));
  return {
    ok: true,
    who: {
      name: q.name,
      department: r.event.showDepartment ? q.department : null,
      ideas: q.wishlist, likes: q.likes, avoid: q.avoid, dietary: q.dietary, deliveryNote: q.deliveryNote,
    },
  };
}

/** Giver's own progress: bought, handed over, or undo back to not bought. */
export async function setGift(token: string, status: "none" | "purchased" | "handed_over") {
  const { p, event } = await load(token);
  if (event.status !== "drawn") back(token, "error", "This can't be changed now.");
  const [a] = await db.update(A).set({ giftStatus: status, giftAt: new Date() })
    .where(and(eq(A.eventId, event.id), eq(A.giverId, p.id), eq(A.active, true))).returning({ id: A.id });
  if (!a) back(token, "error", "You're not in the draw.");
  back(token, "ok", { none: "Marked as not bought yet.", purchased: "Nice! Marked as bought.", handed_over: "Marked as handed over. Thank you, Santa!" }[status]);
}

/** Recipient confirms their own gift arrived. Undo works for 10 minutes. */
export async function setReceived(token: string, received: boolean) {
  const { p, event } = await load(token);
  if (event.status !== "drawn") back(token, "error", "This can't be changed now.");
  const [a] = await db.select().from(A).where(and(eq(A.eventId, event.id), eq(A.recipientId, p.id), eq(A.active, true)));
  if (!a) back(token, "error", "You're not in the draw.");
  if (!received && a.receivedAt && Date.now() - a.receivedAt.getTime() > UNDO_MS) back(token, "error", "It's too late to undo. Please tell HR if something's wrong.");
  await db.update(A).set({ receivedAt: received ? new Date() : null }).where(eq(A.id, a.id));
  back(token, "ok", received ? "Lovely! Thanks for letting us know your gift arrived." : "Undone.");
}
