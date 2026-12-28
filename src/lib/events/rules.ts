/** Wording, dates and reply rules for company events. Pure module (no DB). */
import type { CompanyEvent, EventChoice } from "@/db/schema";

export const MAX_CHOICES = 8;
export const MAX_COMMENT = 1000;

export const CHOICE_PRESETS: Array<{ name: string; labels: string[] }> = [
  { name: "Attendance", labels: ["I'm coming", "Maybe", "Can't make it"] },
  { name: "Interest", labels: ["I'm interested", "Tell me more", "Not this time"] },
  { name: "Taking part", labels: ["I'll take part", "I'll come to watch", "I can help organise", "Can't make it"] },
];

export const STATUS_INFO = {
  open: { label: "Taking replies", tone: "bg-emerald-50 text-emerald-800" },
  closed: { label: "Replies closed", tone: "bg-slate-100 text-slate-700" },
  cancelled: { label: "Cancelled", tone: "bg-red-50 text-red-700" },
} as const;
export type ReplyState = keyof typeof STATUS_INFO;

type Timing = Pick<CompanyEvent, "status" | "startsAt" | "repliesCloseAt">;

/** When replies stop: the date HR set, else when the event starts. Null means only when HR closes it. */
export const closesAt = (e: Pick<CompanyEvent, "startsAt" | "repliesCloseAt">) => e.repliesCloseAt ?? e.startsAt;

/** Whether the link takes replies right now. */
export function replyState(e: Timing, now = Date.now()): ReplyState {
  if (e.status === "cancelled") return "cancelled";
  const end = closesAt(e);
  return e.status !== "open" || (end && end.getTime() <= now) ? "closed" : "open";
}

/** Over: the end (or the start's own day in India, when there is no end) has passed. */
export function isPast(e: Pick<CompanyEvent, "startsAt" | "endsAt">, now = Date.now()) {
  if (e.endsAt) return e.endsAt.getTime() < now;
  if (!e.startsAt) return false;
  const day = (t: number) => Math.floor((t + 5.5 * 3_600_000) / 86_400_000);
  return day(e.startsAt.getTime()) < day(now);
}

const part = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", ...o }).format(d);
const dayOf = (d: Date) => part(d, { weekday: "short", day: "numeric", month: "short", year: "numeric" }).replace(/, (\d{4})$/, " $1");
const timeOf = (d: Date) => part(d, { hour: "numeric", minute: "2-digit", hour12: true });

/** "Fri, 2 Jan 2027, 4:00 pm" in India time. */
export const dateTime = (d: Date) => `${dayOf(d)}, ${timeOf(d)}`;

/** Start and end together, without repeating the day when it's the same. Empty when there is no date. */
export function whenText(e: Pick<CompanyEvent, "startsAt" | "endsAt">) {
  if (!e.startsAt) return "";
  if (!e.endsAt) return dateTime(e.startsAt);
  return dayOf(e.startsAt) === dayOf(e.endsAt)
    ? `${dateTime(e.startsAt)} to ${timeOf(e.endsAt)}`
    : `${dateTime(e.startsAt)} to ${dateTime(e.endsAt)}`;
}

/**
 * Reads the answer rows from HR's form (choice_id and choice_label, in order).
 * Known ids are kept so earlier replies still point at the right answer; new
 * rows get the next free id.
 */
export function readChoices(ids: string[], labels: string[], existing: EventChoice[]): { ok: true; choices: EventChoice[] } | { ok: false; message: string } {
  const known = new Set(existing.map((c) => c.id));
  let next = Math.max(0, ...existing.map((c) => Number(c.id.slice(1)) || 0)) + 1;
  const out: EventChoice[] = [];
  labels.forEach((raw, i) => {
    const label = raw.trim().replace(/\s+/g, " ").slice(0, 80);
    if (!label) return;
    const id = known.has(ids[i]) && !out.some((c) => c.id === ids[i]) ? ids[i] : `c${next++}`;
    out.push({ id, label });
  });
  if (!out.length) return { ok: false, message: "Add at least one answer people can pick." };
  if (out.length > MAX_CHOICES) return { ok: false, message: `Use at most ${MAX_CHOICES} answers.` };
  if (new Set(out.map((c) => c.label.toLowerCase())).size !== out.length) return { ok: false, message: "Two answers are the same. Please change one." };
  return { ok: true, choices: out };
}

/** Checks a picked answer against the event. Unknown ids are refused, not dropped, so nobody's reply silently changes. */
export function checkPicked(e: Pick<CompanyEvent, "choices" | "allowMultiple">, picked: unknown): { ok: true; ids: string[] } | { ok: false; message: string } {
  const list = Array.isArray(picked) ? [...new Set(picked.map(String))] : [];
  if (!list.length) return { ok: false, message: "Please pick an answer." };
  if (list.some((id) => !e.choices.some((c) => c.id === id))) return { ok: false, message: "The answers have changed. Please reload the page and pick again." };
  if (!e.allowMultiple && list.length > 1) return { ok: false, message: "Please pick one answer." };
  return { ok: true, ids: e.choices.filter((c) => list.includes(c.id)).map((c) => c.id) };
}

export const labelsFor = (choices: EventChoice[], ids: string[]) => choices.filter((c) => ids.includes(c.id)).map((c) => c.label).join(", ");

/** Names compared without case or extra spaces. */
export const nameKey = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

type Msg = Pick<CompanyEvent, "title" | "details" | "startsAt" | "endsAt" | "place" | "repliesCloseAt"> & { link: string; company: string };

const facts = (m: Msg) => [m.startsAt && `🗓 ${whenText(m)}`, m.place && `📍 ${m.place}`].filter((x): x is string => !!x);
const replyBy = (m: Msg) => (m.repliesCloseAt ? `Please reply by ${dateTime(m.repliesCloseAt)}:` : "Tap to reply (no login needed):");

/** The announcement for the office WhatsApp group. */
export function announceMessage(m: Msg) {
  const details = m.details && m.details.length > 600 ? `${m.details.slice(0, 600).trimEnd()}…` : m.details;
  return [`📢 *${m.title}*`, ...facts(m), ...(details ? ["", details] : []), "", replyBy(m), m.link, "", `${m.company} HR`].join("\n");
}

/** Shorter text for email links, which some mail apps cut off at about 2,000 characters. */
export function emailMessage(m: Msg) {
  return ["Hi all,", "", m.title, ...facts(m), "", replyBy(m), m.link, "", `${m.company} HR`].join("\n");
}

export function nudgeMessage(m: Msg & { name: string }) {
  return [`Hi ${m.name.split(" ")[0]},`, "", `We haven't had your reply for ${m.title} yet.`, ...facts(m), "", replyBy(m), m.link, "", `${m.company} HR`].join("\n");
}

/** Splits text into plain parts and web links, so links HR types can be tapped. */
export function linkParts(text: string): Array<{ text: string; href?: string }> {
  return text.split(/(https?:\/\/[^\s<>"]+)/g).filter(Boolean).flatMap((t) => {
    if (!/^https?:\/\//.test(t)) return [{ text: t }];
    const url = t.replace(/[.,;:!?)\]]+$/, "");
    const tail = t.slice(url.length);
    return [{ text: url, href: url }, ...(tail ? [{ text: tail }] : [])];
  });
}
