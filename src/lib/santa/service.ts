import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { headers } from "next/headers";
import { db, schema } from "@/db";
import type { SantaEvent, SantaParticipant } from "@/db/schema";
import { draw, isRuleMode, validate, type DrawInput, type DrawPerson, type LiveLink } from "./draw";
import { unmetSummary } from "./text";

const { santaEvents: E, santaParticipants: P, santaAssignments: A, santaExclusions: X, employees } = schema;

// ---- Personal links ---------------------------------------------------------
// A link is the participant id plus an HMAC of their random link key. The DB
// holds only the key, so a database copy alone can't open anyone's link.

export const newLinkKey = () => randomBytes(18).toString("base64url");

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET must be set (32+ characters)");
  return s;
}

function sign(id: number, key: string) {
  return createHmac("sha256", secret()).update(`santa:${id}:${key}`).digest("base64url").slice(0, 32);
}

export function linkToken(p: { id: number; linkKey: string }) {
  return `${p.id.toString(36)}.${sign(p.id, p.linkKey)}`;
}

/** The participant and event behind a personal link, or null for a bad or old link. */
export async function fromToken(token: string): Promise<{ p: SantaParticipant; event: SantaEvent } | null> {
  const m = /^([0-9a-z]{1,10})\.([A-Za-z0-9_-]{32})$/.exec(token ?? "");
  if (!m) return null;
  const id = parseInt(m[1], 36);
  const [row] = await db.select({ p: P, event: E }).from(P).innerJoin(E, eq(E.id, P.eventId)).where(eq(P.id, id));
  if (!row) return null;
  const want = Buffer.from(sign(row.p.id, row.p.linkKey));
  const got = Buffer.from(m[2]);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  return row;
}

// ---- Shared event link (one link for a WhatsApp group) ---------------------
// People pick their own name and set a PIN. Names can only be claimed before
// the draw; afterwards the PIN (or HR's personal link) is the way back in.

export function eventToken(id: number) {
  const sig = createHmac("sha256", secret()).update(`santa-event:${id}`).digest("base64url").slice(0, 24);
  return `${id.toString(36)}.${sig}`;
}

export async function eventFromToken(token: string): Promise<SantaEvent | null> {
  const m = /^([0-9a-z]{1,10})\.([A-Za-z0-9_-]{24})$/.exec(token ?? "");
  if (!m) return null;
  const id = parseInt(m[1], 36);
  const want = Buffer.from(eventToken(id).split(".")[1]);
  const got = Buffer.from(m[2]);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  return (await db.query.santaEvents.findFirst({ where: eq(E.id, id) })) ?? null;
}

/** Cookie that remembers who picked a name on this phone, holding their personal link token. */
export const deviceCookie = (eventId: number) => `santa_${eventId}`;

/** Start of personal links: APP_URL, else the production domain on production, else this request's host. */
export async function linkBase() {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  if (process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

// ---- Draw -------------------------------------------------------------------

export function rulesOf(e: SantaEvent): DrawInput["rules"] {
  return {
    department: isRuleMode(e.ruleDepartment) ? e.ruleDepartment : "off",
    manager: isRuleMode(e.ruleManager) ? e.ruleManager : "off",
    mutual: isRuleMode(e.ruleMutual) ? e.ruleMutual : "off",
  };
}

/** People for the draw, with department and manager read from the employee record today. */
export async function drawPeople(eventId: number, ids?: number[]): Promise<DrawPerson[]> {
  const rows = await db
    .select({ id: P.id, name: P.name, employeeId: P.employeeId, department: P.department, liveDept: employees.department, manager: employees.reportingManagerId })
    .from(P).leftJoin(employees, eq(employees.id, P.employeeId))
    .where(ids ? and(eq(P.eventId, eventId), inArray(P.id, ids.length ? ids : [-1])) : and(eq(P.eventId, eventId), eq(P.rsvp, "joined")));
  return rows.map((r) => ({ id: r.id, name: r.name, employeeId: r.employeeId, department: r.liveDept ?? r.department, managerEmployeeId: r.manager }));
}

export async function drawInputFor(e: SantaEvent, people: DrawPerson[]): Promise<DrawInput> {
  const exclusions = (await db.select().from(X).where(eq(X.eventId, e.id))).map((x) => ({ from: x.fromId, to: x.toId, both: x.bothWays }));
  let previous: Array<[number, number]> = [];
  if (e.avoidEventId) {
    const rows = await db.select({ g: A.giverId, r: A.recipientId }).from(A)
      .where(and(eq(A.eventId, e.avoidEventId), eq(A.active, true)));
    const emp = new Map((await db.select({ id: P.id, emp: P.employeeId }).from(P).where(eq(P.eventId, e.avoidEventId))).map((p) => [p.id, p.emp]));
    previous = rows.map((r) => [emp.get(r.g), emp.get(r.r)]).filter((x): x is [number, number] => x[0] != null && x[1] != null);
  }
  return { people, rules: rulesOf(e), exclusions, previous };
}

export class DrawChanged extends Error {}

export type DrawOutcome = { ok: true; summary: string; count: number } | { ok: false; message: string; stuck: string[] };

/**
 * Draws names for everyone who joined, checks the result independently and
 * saves it in one transaction. Running it twice is safe: the second run sees
 * the event already drawn.
 */
export async function runDraw(eventId: number): Promise<DrawOutcome> {
  const e = await db.query.santaEvents.findFirst({ where: eq(E.id, eventId) });
  if (!e) return { ok: false, message: "Event not found.", stuck: [] };
  if (e.status === "drawn") return { ok: true, summary: e.drawSummary ?? "", count: 0 };
  if (e.status !== "open") return { ok: false, message: "This event isn't taking a draw any more.", stuck: [] };

  const people = await drawPeople(eventId);
  const input = await drawInputFor(e, people);
  const result = draw(input);
  if (!result.ok) return { ok: false, message: result.message, stuck: result.stuck };
  const problems = validate(result.pairs, input);
  if (problems.length) {
    console.error("santa draw failed validation", eventId, problems);
    return { ok: false, message: "The draw failed its safety check, so nothing was saved. Please try again.", stuck: [] };
  }
  const summary = unmetSummary(result.unmet);
  try {
    await db.transaction(async (tx) => {
      const [locked] = await tx.select().from(E).where(eq(E.id, eventId)).for("update");
      if (!locked || locked.status !== "open") throw new DrawChanged("status");
      const now = await tx.select({ id: P.id }).from(P).where(and(eq(P.eventId, eventId), eq(P.rsvp, "joined")));
      const same = now.length === people.length && now.every((r) => result.pairs.has(r.id));
      if (!same) throw new DrawChanged("roster");
      await tx.update(A).set({ active: false }).where(eq(A.eventId, eventId));
      await tx.insert(A).values([...result.pairs].map(([giverId, recipientId]) => ({ eventId, giverId, recipientId })));
      await tx.update(E).set({ status: "drawn", drawnAt: new Date(), drawSummary: summary, updatedAt: new Date() }).where(eq(E.id, eventId));
    });
  } catch (err) {
    if (err instanceof DrawChanged) {
      return { ok: false, message: "Someone changed their reply while the draw ran. Nothing was saved; please draw again.", stuck: [] };
    }
    throw err;
  }
  return { ok: true, summary, count: people.length };
}

/** Current pairings with what each Santa has done, for changes after the draw. Never shown to HR. */
export async function liveLinks(eventId: number): Promise<LiveLink[]> {
  const rows = await db.select().from(A).where(and(eq(A.eventId, eventId), eq(A.active, true)));
  return rows.map((r) => ({ giver: r.giverId, recipient: r.recipientId, opened: !!r.openedAt, committed: r.giftStatus !== "none" || !!r.receivedAt }));
}

// ---- Progress for HR (no pairings) -------------------------------------------

export type PersonProgress = { opened: boolean; gift: string; received: boolean; inDraw: boolean };

/** Per person: did they open their card, how far is their gift, did they get one. */
export async function progressByPerson(eventId: number) {
  const rows = await db.select().from(A).where(and(eq(A.eventId, eventId), eq(A.active, true)));
  const out = new Map<number, PersonProgress>();
  const get = (id: number) => out.get(id) ?? { opened: false, gift: "none", received: false, inDraw: true };
  for (const r of rows) {
    out.set(r.giverId, { ...get(r.giverId), opened: !!r.openedAt, gift: r.giftStatus });
    out.set(r.recipientId, { ...get(r.recipientId), received: !!r.receivedAt });
  }
  return out;
}
