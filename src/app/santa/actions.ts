"use server";
import bcrypt from "bcryptjs";
import { and, eq, isNull, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { deviceCookie, eventFromToken, fromToken, linkToken } from "@/lib/santa/service";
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

// ---- Shared event link: pick your name, set or enter a PIN -------------------

const MAX_PIN_FAILS = 5;

function backToPick(eventTok: string, pid: number | null, msg: string): never {
  redirect(`/santa/e/${encodeURIComponent(eventTok)}?${pid ? `pick=${pid}&` : ""}error=${encodeURIComponent(msg)}`);
}

async function rememberAndGo(eventId: number, p: { id: number; linkKey: string }): Promise<never> {
  const tok = linkToken(p);
  (await cookies()).set(deviceCookie(eventId), tok, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/santa", maxAge: 60 * 60 * 24 * 60,
  });
  redirect(`/santa/${tok}`);
}

async function personOn(eventTok: string, pid: number) {
  const e = await eventFromToken(eventTok);
  if (!e) redirect(`/santa/e/${encodeURIComponent(eventTok)}`);
  if (e.status === "closed" || e.status === "cancelled") backToPick(eventTok, null, "This exchange has ended.");
  const p = await db.query.santaParticipants.findFirst({ where: and(eq(P.id, pid), eq(P.eventId, e.id)) });
  if (!p || p.rsvp === "removed") backToPick(eventTok, null, "That name isn't on the list. Please talk to HR.");
  return { e, p };
}

/** First time: "this is me", and choose a PIN for coming back. */
export async function claimName(eventTok: string, pid: number, fd: FormData) {
  const { e, p } = await personOn(eventTok, pid);
  if (p.claimedAt) backToPick(eventTok, pid, "Someone has already picked this name. Enter the PIN, or talk to HR if it wasn't you.");
  if (e.status !== "open" && !e.simpleMode) backToPick(eventTok, pid, "Names are already drawn. Please ask HR for your personal link.");
  const pin = String(fd.get("pin") ?? ""), again = fd.has("pin2") ? String(fd.get("pin2")) : pin;
  if (fd.get("confirm") !== "yes" && fd.get("me") !== "on") backToPick(eventTok, pid, `Please confirm you are ${p.name}.`);
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) backToPick(eventTok, pid, "Please enter your email address.");
  if (!/^\d{4}$/.test(pin)) backToPick(eventTok, pid, "Your PIN needs to be 4 numbers.");
  if (pin !== again) backToPick(eventTok, pid, "The two PINs don't match. Please try again.");
  // The email HR set for this Secret Santa wins; else the employee record's email; else nothing to check.
  let expected = p.email;
  if (!expected && p.employeeId) {
    const emp = await db.query.employees.findFirst({ where: eq(schema.employees.id, p.employeeId), columns: { email: true } });
    expected = emp?.email ?? null;
  }
  if (expected && expected.trim().toLowerCase() !== email) backToPick(eventTok, pid, `That email doesn't match our records for ${p.name}. Please use your work email, or talk to HR.`);
  const [won] = await db.update(P).set({ claimEmail: email, claimedAt: new Date(), pinHash: await bcrypt.hash(pin, 10), pinFails: 0, lastSeenAt: new Date() })
    .where(and(eq(P.id, p.id), isNull(P.claimedAt))).returning({ id: P.id, linkKey: P.linkKey });
  if (!won) backToPick(eventTok, pid, "Someone picked this name a moment ago. Talk to HR if it wasn't you.");
  await rememberAndGo(e.id, won);
}

/** Coming back on the shared link: enter your PIN. Five wrong tries locks it until HR resets it. */
export async function unlockName(eventTok: string, pid: number, fd: FormData) {
  const { e, p } = await personOn(eventTok, pid);
  if (!p.claimedAt || !p.pinHash) backToPick(eventTok, pid, "This name hasn't been picked yet.");
  if (p.pinFails >= MAX_PIN_FAILS) backToPick(eventTok, pid, "Too many wrong PINs. Please ask HR to reset it or send your personal link.");
  const ok = await bcrypt.compare(String(fd.get("pin") ?? ""), p.pinHash);
  if (!ok) {
    await db.update(P).set({ pinFails: sql`${P.pinFails} + 1` }).where(eq(P.id, p.id));
    const left = MAX_PIN_FAILS - p.pinFails - 1;
    backToPick(eventTok, pid, left > 0 ? `That PIN isn't right. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong PINs. Please ask HR to reset it.");
  }
  await db.update(P).set({ pinFails: 0, lastSeenAt: new Date() }).where(eq(P.id, p.id));
  await rememberAndGo(e.id, p);
}

/** "Not me": forget the name remembered on this phone. */
export async function forgetDevice(eventTok: string) {
  const e = await eventFromToken(eventTok);
  if (e) (await cookies()).delete({ name: deviceCookie(e.id), path: "/santa" });
  redirect(`/santa/e/${encodeURIComponent(eventTok)}`);
}
