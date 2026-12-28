import "server-only";
import { and, asc, eq, inArray, lt, lte, sql } from "drizzle-orm";
import { after } from "next/server";
import nodemailer from "nodemailer";
import { db, schema } from "@/db";
import type { EmailSettings } from "@/db/schema";
import { MAX_ATTEMPTS, afterError, backoffMinutes, cannotSend, isEmail } from "./rules";

const O = schema.emailOutbox;

export type NewEmail = {
  kind: string;
  dedupeKey?: string;
  /** Null when the person has no address; it is still logged, so HR can see who missed out. */
  to: string | null;
  toName?: string | null;
  employeeId?: number | null;
  subject: string;
  html: string;
  text: string;
};

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Records emails to send. Call it inside the transaction that makes the change
 * the email is about, then call deliverSoon() after the transaction. Emails
 * this deployment may not send are logged as skipped, never left queued: the
 * live app shares this table and would otherwise send a preview's test email.
 */
export async function queueEmails(tx: Tx | typeof db, emails: NewEmail[]): Promise<number[]> {
  if (!emails.length) return [];
  const blocked = cannotSend(process.env);
  const rows = await tx.insert(O).values(emails.map((e) => {
    const ok = isEmail(e.to);
    const problem = !ok ? "No email address on their profile" : blocked;
    return {
      kind: e.kind, dedupeKey: e.dedupeKey ?? null, toEmail: ok ? e.to : null, toName: e.toName ?? null, employeeId: e.employeeId ?? null,
      subject: e.subject.replace(/[\r\n]+/g, " "), html: e.html, textBody: e.text,
      status: problem ? "skipped" : "queued", problem,
    };
  })).onConflictDoNothing({ target: O.dedupeKey }).returning({ id: O.id });
  return rows.map((r) => r.id);
}

/** Sends queued emails once the response is done, so nobody waits on the mail server. The hourly job retries what is left. */
export function deliverSoon() {
  after(async () => {
    try {
      await deliverDue();
    } catch (e) {
      console.error("email delivery failed", e);
    }
  });
}

function transport() {
  const port = Number(process.env.SMTP_PORT || 465);
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST, port, secure: port === 465, requireTLS: port !== 465 && process.env.SMTP_ALLOW_PLAIN !== "1",
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
  });
}

/** Takes one due email for this process; concurrent runs never pick the same one. */
async function claimNext() {
  const next = db.select({ id: O.id }).from(O)
    .where(and(inArray(O.status, ["queued", "sending"]), lte(O.nextAttemptAt, sql`now()`), lt(O.attempts, 2 * MAX_ATTEMPTS)))
    .orderBy(asc(O.nextAttemptAt), asc(O.id)).limit(1).for("update", { skipLocked: true });
  const [row] = await db.update(O)
    // If this process dies mid-send, the row falls due again after ten minutes.
    .set({ status: "sending", attempts: sql`${O.attempts} + 1`, nextAttemptAt: sql`now() + interval '10 minutes'` })
    .where(inArray(O.id, next)).returning();
  return row;
}

/** Sends due emails, stopping at `max` or after 40 seconds. */
export async function deliverDue(max = 100) {
  const result = { sent: 0, retry: 0, failed: 0 };
  if (cannotSend(process.env)) return result;
  const stopAt = Date.now() + 40_000;
  const mailer = transport();
  try {
    for (let i = 0; i < max && Date.now() < stopAt; i++) {
      const row = await claimNext();
      if (!row) break;
      try {
        await mailer.sendMail({
          from: { name: process.env.MAIL_FROM_NAME || process.env.COMPANY_NAME || "EzyHelpers", address: process.env.MAIL_FROM || process.env.SMTP_USER! },
          to: row.toName ? { name: row.toName, address: row.toEmail! } : row.toEmail!,
          subject: row.subject, html: row.html, text: row.textBody,
          // Same id on every try, so mail servers and apps can spot a repeat.
          messageId: `<hrms-${row.id}-${row.createdAt.getTime()}@ezyhelpers.com>`,
          headers: { "Auto-Submitted": "auto-generated" },
        });
      } catch (err) {
        const e = err as { code?: string; responseCode?: number; message?: string };
        const { final, problem } = afterError(e, row.attempts);
        console.error("email send failed", { id: row.id, kind: row.kind, attempts: row.attempts, code: e.code, responseCode: e.responseCode });
        await db.update(O).set({
          status: final ? "failed" : "queued", problem,
          nextAttemptAt: new Date(Date.now() + backoffMinutes(row.attempts) * 60_000),
        }).where(eq(O.id, row.id));
        if (final) result.failed++; else result.retry++;
        // Sign-in or connection trouble hits every email alike; leave the rest for later.
        if (!e.responseCode || e.code === "EAUTH") break;
        continue;
      }
      await db.update(O).set({ status: "sent", sentAt: new Date(), problem: null }).where(eq(O.id, row.id));
      result.sent++;
    }
  } finally {
    mailer.close();
  }
  return result;
}

/** Puts a failed or skipped email back in the queue. The address is read again, in case HR has since filled it in. */
export async function requeue(id: number, address: string | null): Promise<string | null> {
  const blocked = cannotSend(process.env);
  if (blocked) return blocked;
  if (!isEmail(address)) return "Add an email address to their profile first";
  const [row] = await db.update(O).set({ status: "queued", toEmail: address, attempts: 0, problem: null, nextAttemptAt: new Date() })
    .where(and(eq(O.id, id), inArray(O.status, ["failed", "skipped"]))).returning({ id: O.id });
  return row ? null : "That email has already been sent";
}

export async function getEmailSettings(): Promise<EmailSettings> {
  const find = () => db.query.emailSettings.findFirst({ where: eq(schema.emailSettings.id, 1) });
  const row = await find();
  if (row) return row;
  await db.insert(schema.emailSettings).values({ id: 1 }).onConflictDoNothing();
  return (await find())!;
}
