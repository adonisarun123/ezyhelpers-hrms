/** Wording, dates and wishlist checks for Secret Santa. Pure module (no DB). */
import type { SantaIdea } from "@/db/schema";
import type { RuleMode } from "./draw";

export const MAX_IDEAS = 10;
const TZ = "Asia/Kolkata";

export const FORMATS = { office: "In the office", remote: "Remote", hybrid: "Office and remote" } as const;
export type SantaFormat = keyof typeof FORMATS;
export const isFormat = (v: unknown): v is SantaFormat => typeof v === "string" && v in FORMATS;

export const RULE_LABELS: Record<RuleMode, string> = { off: "Don't mind", prefer: "Try to", require: "Must" };

export const STATUS_INFO: Record<string, { label: string; tone: string }> = {
  open: { label: "Taking replies", tone: "bg-sky-50 text-sky-800" },
  drawn: { label: "Names drawn", tone: "bg-emerald-50 text-emerald-800" },
  closed: { label: "Finished", tone: "bg-slate-100 text-slate-700" },
  cancelled: { label: "Cancelled", tone: "bg-red-50 text-red-700" },
};

export function rupeeRange(min: number | null, max: number) {
  const f = (n: number) => `₹${n.toLocaleString("en-IN")}`;
  return min ? `${f(min)}–${f(max)}` : `Up to ${f(max)}`;
}

/** "23 Dec, 4:00 pm" in India time. */
export function istDateTime(d: Date | null | undefined) {
  if (!d) return "";
  // A date with no time (midnight India time) reads as just the day, e.g. "23 Dec".
  if ((d.getTime() + 5.5 * 3_600_000) % 86_400_000 === 0)
    return new Intl.DateTimeFormat("en-IN", { timeZone: TZ, day: "numeric", month: "short", weekday: "short" }).format(d);
  return new Intl.DateTimeFormat("en-IN", { timeZone: TZ, day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true })
    .format(d);
}

/** Value for <input type="datetime-local"> showing India time. */
export function toIstInput(d: Date | null | undefined) {
  if (!d) return "";
  const t = new Date(d.getTime() + 5.5 * 3600_000);
  return t.toISOString().slice(0, 16);
}

/** Reads <input type="datetime-local"> as India time. Null when empty or invalid. */
export function fromIstInput(v: unknown): Date | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  const d = new Date(`${v}:00+05:30`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Only plain https shop links; anything else is dropped. */
export function cleanLink(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const s = v.trim();
  if (!s) return undefined;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    if (u.protocol !== "https:" || !u.hostname.includes(".")) return undefined;
    return u.toString().slice(0, 500);
  } catch {
    return undefined;
  }
}

export function linkDomain(link: string) {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** Gift ideas from a form: idea_title_0..9, idea_link_0..9, idea_note_0..9. */
export function ideasFromForm(fd: FormData): SantaIdea[] {
  const out: SantaIdea[] = [];
  for (let i = 0; i < MAX_IDEAS; i++) {
    const title = String(fd.get(`idea_title_${i}`) ?? "").trim().slice(0, 120);
    const link = cleanLink(fd.get(`idea_link_${i}`));
    const note = String(fd.get(`idea_note_${i}`) ?? "").trim().slice(0, 300);
    if (!title && !link) continue;
    out.push({ title: title || linkDomain(link!) || "Gift idea", ...(link ? { link } : {}), ...(note ? { note } : {}) });
  }
  return out;
}

export const short = (v: unknown, max: number) => {
  const s = String(v ?? "").trim().slice(0, max);
  return s || null;
};

// ---- Messages HR sends by WhatsApp or email ---------------------------------

type Msg = { name: string; event: string; budget: string; link: string; deadline?: string; exchange?: string; company: string };

export function inviteMessage(m: Msg) {
  return [
    `Hi ${m.name.split(" ")[0]},`,
    "",
    `You're invited to ${m.event}, our Secret Santa gift exchange 🎁`,
    `Budget: ${m.budget}${m.exchange ? ` · Exchange: ${m.exchange}` : ""}`,
    m.deadline ? `Please say yes or no by ${m.deadline}.` : "Please say if you'd like to join.",
    "",
    `Your private link (don't share it, it's only for you):`,
    m.link,
    "",
    `${m.company} HR`,
  ].join("\n");
}

export function reminderMessage(m: Msg & { kind: "rsvp" | "drawn" | "unopened" | "gift" | "received" }) {
  const first = m.name.split(" ")[0];
  const line = {
    rsvp: `There's still time to join ${m.event}${m.deadline ? ` (replies close ${m.deadline})` : ""}.`,
    drawn: `Names for ${m.event} are drawn! Your gift tag is ready. Open it somewhere private.`,
    unopened: `Your Secret Santa name for ${m.event} is waiting for you.`,
    gift: `Gift exchange day for ${m.event} is coming up${m.exchange ? ` (${m.exchange})` : ""}. Check your next step.`,
    received: `Did your Secret Santa gift arrive? Please confirm, or let HR know if something's wrong.`,
  }[m.kind];
  return [`Hi ${first},`, "", line, "", "Your private link:", m.link, "", `${m.company} HR`].join("\n");
}

/** One message for the office WhatsApp group with the shared link. */
export function groupMessage(m: { event: string; budget: string; link: string; deadline?: string; exchange?: string; company: string; simple?: boolean }) {
  if (m.simple) return [
    `🎅 ${m.event}: your Secret Santa match is ready!`,
    "",
    `Budget: ${m.budget}${m.exchange ? ` · Gift exchange: ${m.exchange}` : ""}`,
    "",
    "1. Open the link and tap YOUR OWN name",
    "2. Choose a 4-digit PIN (so only you can open it)",
    "3. Unwrap the gift to see who you're buying for 🤫",
    "",
    m.link,
    "",
    `${m.company} HR`,
  ].join("\n");
  return [
    `🎁 ${m.event}: our Secret Santa is here!`,
    "",
    `Budget: ${m.budget}${m.exchange ? ` · Exchange: ${m.exchange}` : ""}`,
    "",
    "1. Open the link and tap YOUR OWN name",
    "2. Choose a 4-digit PIN (you'll need it to come back)",
    `3. Say if you're joining${m.deadline ? ` by ${m.deadline}` : ""} and add a few gift ideas`,
    "",
    m.link,
    "",
    `${m.company} HR`,
  ].join("\n");
}

/** Mail link with subject and body filled in. */
export function mailtoLink(email: string, subject: string, body: string) {
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function unmetSummary(u: { department: number; manager: number; mutual: number; repeat: number }) {
  const parts: string[] = [];
  if (u.department) parts.push(`${u.department} ${u.department === 1 ? "person gives" : "people give"} within their own department`);
  if (u.manager) parts.push(`${u.manager} manager and team-member ${u.manager === 1 ? "pairing" : "pairings"}`);
  if (u.mutual) parts.push(`${u.mutual} ${u.mutual === 1 ? "pair gives" : "pairs give"} to each other`);
  if (u.repeat) parts.push(`${u.repeat} ${u.repeat === 1 ? "pairing repeats" : "pairings repeat"} the earlier event`);
  return parts.length ? `All must rules met. Couldn't avoid: ${parts.join("; ")}.` : "All rules met.";
}

/** Milliseconds since a moment (negative if it's still ahead). */
export const ageMs = (d: Date) => Date.now() - d.getTime();
