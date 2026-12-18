/** Rules for short permissions (a few hours away during a working day). Pure, so it can be tested. */

/** "09:30" → 570. Returns null for anything that is not a 24-hour HH:MM time. */
export function toMinutes(t: unknown): number | null {
  if (typeof t !== "string" || !/^\d{2}:\d{2}$/.test(t)) return null;
  const [h, m] = t.split(":").map(Number);
  if (h > 23 || m > 59) return null;
  return h * 60 + m;
}

/** 570 → "9:30 am". */
export function timeLabel(t: string) {
  const mins = toMinutes(t);
  if (mins === null) return t;
  const h = Math.floor(mins / 60), m = mins % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

/** 90 → "1 hr 30 min". */
export function durationLabel(minutes: number) {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}

export type PermissionRules = { perMonth: number; maxMinutes: number };
export type PermissionCheck = { ok: true; minutes: number } | { ok: false; error: string };

/**
 * Checks one request. `usedThisMonth` counts the employee's other pending or
 * approved permissions in the same calendar month.
 */
export function checkPermission(start: unknown, end: unknown, rules: PermissionRules, usedThisMonth: number): PermissionCheck {
  const a = toMinutes(start), b = toMinutes(end);
  if (a === null || b === null) return { ok: false, error: "Enter a start and end time" };
  if (b <= a) return { ok: false, error: "The end time must be after the start time" };
  const minutes = b - a;
  if (rules.maxMinutes > 0 && minutes > rules.maxMinutes) {
    return { ok: false, error: `A permission can be at most ${durationLabel(rules.maxMinutes)}. For longer, apply for half-day leave.` };
  }
  if (rules.perMonth > 0 && usedThisMonth >= rules.perMonth) {
    return { ok: false, error: `Only ${rules.perMonth} permission(s) are allowed a month, and they are used up. Apply for half-day leave instead.` };
  }
  return { ok: true, minutes };
}
