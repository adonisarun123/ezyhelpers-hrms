/**
 * Hide most of an ID so it can be shown on screen: keeps the last `keep`
 * characters. "123456789012" -> "•••• 9012". Null or empty stays null.
 */
export function maskTail(value: string | null | undefined, keep = 4): string | null {
  const v = (value ?? "").replace(/\s+/g, "");
  if (!v) return null;
  if (v.length <= keep) return "•".repeat(v.length);
  return `•••• ${v.slice(-keep)}`;
}

/** PAN keeps its first two and last character: "ABCDE1234F" -> "AB•••••••F". */
export function maskPan(value: string | null | undefined): string | null {
  const v = (value ?? "").trim().toUpperCase();
  if (!v) return null;
  if (v.length < 4) return "•".repeat(v.length);
  return `${v.slice(0, 2)}${"•".repeat(v.length - 3)}${v.slice(-1)}`;
}

/** "2026-12-19" -> "19-12-2026"; null stays null. */
export const dmy = (d: string | null | undefined) => (d ? d.split("-").reverse().join("-") : null);
