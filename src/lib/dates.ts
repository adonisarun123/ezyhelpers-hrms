/** Date helpers working on ISO "YYYY-MM-DD" strings in UTC, so time zones never shift a day. */

export const iso = (d: Date) => d.toISOString().slice(0, 10);

export function parseIso(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const end = parseIso(to).getTime();
  for (let t = parseIso(from).getTime(); t <= end; t += 86400000) out.push(iso(new Date(t)));
  return out;
}

export function monthBounds(year: number, month: number) {
  const first = `${year}-${String(month).padStart(2, "0")}-01`;
  const last = iso(new Date(Date.UTC(year, month, 0)));
  return { first, last };
}

export const weekday = (s: string) => parseIso(s).getUTCDay();

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Today's date in India (IST), as YYYY-MM-DD. */
export function todayIst() {
  return iso(new Date(Date.now() + 5.5 * 3600 * 1000));
}

export const isIsoDate = (s: unknown): s is string =>
  typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(parseIso(s).getTime());
