import { createHash, timingSafeEqual } from "node:crypto";
import { deliverDue } from "@/lib/mail/outbox";
import { queueDueReports } from "@/lib/reports/service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const hash = (s: string) => createHash("sha256").update(s).digest();

/** Runs hourly (vercel.json): queues reports that are due, then sends whatever is waiting. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !timingSafeEqual(hash(req.headers.get("authorization") ?? ""), hash(`Bearer ${secret}`))) {
    return new Response("Unauthorized", { status: 401 });
  }
  let queued = 0, reportError = false;
  try {
    queued = await queueDueReports();
  } catch (e) {
    // Still deliver leave emails; the next hourly run tries the reports again.
    console.error("queueing reports failed", e);
    reportError = true;
  }
  const delivery = await deliverDue();
  console.log("email job", { queued, ...delivery, reportError });
  return Response.json({ queued, ...delivery }, { status: reportError ? 500 : 200 });
}
