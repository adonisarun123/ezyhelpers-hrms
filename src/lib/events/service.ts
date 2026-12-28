import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { and, asc, eq, or, type SQL } from "drizzle-orm";
import { cookies } from "next/headers";
import { db, schema } from "@/db";
import type { CompanyEvent } from "@/db/schema";
import { isPast } from "./rules";

const { companyEvents: E, companyEventResponses: R, employees } = schema;

// ---- Shared link ------------------------------------------------------------
// The event id plus an HMAC of its random key, so links can't be guessed and
// "New link" turns the old one off.

export const newLinkKey = () => randomBytes(18).toString("base64url");

export function eventToken(e: Pick<CompanyEvent, "id" | "linkKey">) {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET must be set (32+ characters)");
  return `${e.id.toString(36)}.${createHmac("sha256", s).update(`event:${e.id}:${e.linkKey}`).digest("base64url").slice(0, 24)}`;
}

/** The event behind a link, or null for a bad or old link. */
export async function eventFromToken(token: string): Promise<CompanyEvent | null> {
  const m = /^([0-9a-z]{1,6})\.[A-Za-z0-9_-]{24}$/.exec(token ?? "");
  if (!m) return null;
  const id = parseInt(m[1], 36);
  if (id > 2_147_483_647) return null;
  const e = await db.query.companyEvents.findFirst({ where: eq(E.id, id) });
  if (!e) return null;
  const want = Buffer.from(eventToken(e)), got = Buffer.from(token);
  return want.length === got.length && timingSafeEqual(want, got) ? e : null;
}

// ---- Who is replying --------------------------------------------------------

const DEVICE = "eh_event_device";
const hash = (key: string) => createHash("sha256").update(key).digest("hex");

/** Hash of this browser's key, or null if it has never replied to anything. */
export async function deviceHash() {
  const key = (await cookies()).get(DEVICE)?.value;
  return key ? hash(key) : null;
}

/** This browser's key hash, creating the key the first time (server actions only). */
export async function ensureDevice() {
  const jar = await cookies();
  const key = jar.get(DEVICE)?.value ?? randomBytes(24).toString("base64url");
  jar.set(DEVICE, key, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/e", maxAge: 60 * 60 * 24 * 180 });
  return hash(key);
}

/** Current staff the event is for. */
export const audienceWhere = (e: Pick<CompanyEvent, "officeId">): SQL =>
  e.officeId ? and(eq(employees.status, "active"), eq(employees.officeId, e.officeId))! : eq(employees.status, "active");

export const audienceNames = (e: Pick<CompanyEvent, "officeId">) =>
  db.select({ id: employees.id, name: employees.name }).from(employees).where(audienceWhere(e)).orderBy(asc(employees.name));

/** Replies this visitor may change: sent from this browser, or their own when signed in. */
export async function myReplies(eventId: number, device: string | null, employeeId: number | null) {
  const mine = [device ? eq(R.deviceHash, device) : null, employeeId ? eq(R.employeeId, employeeId) : null].filter((x): x is SQL => !!x);
  if (!mine.length) return [];
  return db.select().from(R).where(and(eq(R.eventId, eventId), or(...mine))).orderBy(asc(R.id));
}

/** Announced events for one person's home page, soonest first, with their own reply. */
export async function eventsForEmployee(emp: { id: number; officeId: number | null }) {
  const rows = await db.select({ e: E, reply: R }).from(E)
    .leftJoin(R, and(eq(R.eventId, E.id), eq(R.employeeId, emp.id))).where(eq(E.status, "open"));
  return rows.filter(({ e }) => (!e.officeId || e.officeId === emp.officeId) && !isPast(e))
    .sort((a, b) => (a.e.startsAt?.getTime() ?? Infinity) - (b.e.startsAt?.getTime() ?? Infinity) || b.e.id - a.e.id);
}
