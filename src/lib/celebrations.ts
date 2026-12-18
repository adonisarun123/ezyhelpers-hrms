import { parseIso, iso } from "./dates";

export type Celebration = {
  id: number;
  name: string;
  kind: "birthday" | "anniversary";
  /** Date it falls on this time, YYYY-MM-DD. */
  date: string;
  /** 0 = today. */
  inDays: number;
  /** Age turning (birthdays) or years completed (work anniversaries). */
  years: number;
};

function leap(y: number) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

/** Next date (on or after `today`) a yearly date comes round; 29 Feb falls on 28 Feb in other years. */
export function nextOccurrence(dateIso: string, today: string) {
  const [, m, d] = dateIso.split("-").map(Number);
  const ty = Number(today.slice(0, 4));
  for (const y of [ty, ty + 1]) {
    const day = m === 2 && d === 29 && !leap(y) ? 28 : d;
    const s = `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    if (s >= today) return { date: s, year: y };
  }
  return null;
}

/** Birthdays and work anniversaries in the next `days` days (today included), soonest first. */
export function upcomingCelebrations(
  people: { id: number; name: string; dateOfBirth: string | null; dateOfJoining: string | null }[],
  today: string,
  days = 14,
): Celebration[] {
  const t0 = parseIso(today).getTime();
  const out: Celebration[] = [];
  const add = (p: { id: number; name: string }, kind: Celebration["kind"], src: string | null) => {
    if (!src) return;
    const n = nextOccurrence(src, today);
    if (!n) return;
    const inDays = Math.round((parseIso(n.date).getTime() - t0) / 86400000);
    const years = n.year - Number(src.slice(0, 4));
    if (inDays > days) return;
    if (kind === "anniversary" && years < 1) return;
    out.push({ id: p.id, name: p.name, kind, date: n.date, inDays, years });
  };
  for (const p of people) {
    add(p, "birthday", p.dateOfBirth);
    add(p, "anniversary", p.dateOfJoining);
  }
  return out.sort((a, b) => a.inDays - b.inDays || a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
}

export const whenLabel = (inDays: number, date: string) =>
  inDays === 0 ? "Today" : inDays === 1 ? "Tomorrow"
    : parseIso(date).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export { iso };
