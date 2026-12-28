/** Decisions about delivering email. Pure, so they can be tested. */

export const MAX_ATTEMPTS = 5;

export const isEmail = (s: unknown): s is string => typeof s === "string" && s.length <= 254 && /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(s);

/** Work email first, then personal; null when neither is usable. */
export function addressOf(e: { email: string | null; personalEmail: string | null }): string | null {
  return [e.email, e.personalEmail].map((x) => x?.trim().toLowerCase()).find(isEmail) ?? null;
}

type Env = Record<string, string | undefined>;

/**
 * Why this deployment must not send, or null if it may. Previews share the
 * production database, so they never send: a test there would reach real staff.
 */
export function cannotSend(env: Env): string | null {
  if (env.VERCEL_ENV && env.VERCEL_ENV !== "production") return "Not sent: this is a preview copy of the app";
  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS) return "Not sent: the mailbox is not connected yet";
  return null;
}

/** Minutes to wait after the nth failed try: 5, 20, 80, 320. */
export const backoffMinutes = (attempts: number) => 5 * 4 ** Math.max(0, attempts - 1);

/** What to do after a send error. Only the address or message being refused is final; login and network trouble is retried. */
export function afterError(e: { code?: string; responseCode?: number; message?: string }, attempts: number): { final: boolean; problem: string } {
  const code = e.responseCode ?? 0;
  if (e.code === "EAUTH") return { final: attempts >= MAX_ATTEMPTS, problem: "The mailbox refused our sign-in. Check the mailbox password." };
  if (code >= 500 && code < 600) return { final: true, problem: `The mail server refused it (${code}). Check the address.` };
  return { final: attempts >= MAX_ATTEMPTS, problem: "Could not reach the mail server." };
}
