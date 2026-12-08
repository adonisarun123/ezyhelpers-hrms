/** Normalised keys used to spot the same person arriving from different portals. */

export function emailKey(email: string | null | undefined): string | null {
  const e = (email ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}

/** Last 10 digits of an Indian mobile number (drops +91 / 0 prefixes and spaces). */
export function phoneKey(phone: string | null | undefined): string | null {
  const d = (phone ?? "").replace(/\D/g, "");
  if (d.length < 10) return null;
  const last = d.slice(-10);
  return /^\d{10}$/.test(last) ? last : null;
}

export function splitList(s: string | null | undefined): string[] {
  return Array.from(new Set((s ?? "").split(/[,;\n]/).map((x) => x.trim()).filter(Boolean)));
}
