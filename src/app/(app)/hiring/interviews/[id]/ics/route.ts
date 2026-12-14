import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { allowed, getSession } from "@/lib/auth";
import { buildIcs } from "@/lib/hiring/ics";
import { isOnPanel } from "@/lib/hiring/panel";
import { interviewEvent } from "@/lib/hiring/calendar";

/** Calendar invite (.ics) for an interview: HR attaches it to the invitation, panel members add it to their calendar. */
export async function GET(_req: Request, ctx: RouteContext<"/hiring/interviews/[id]/ics">) {
  const s = await getSession();
  if (!s || !(allowed(s, "hiring") || allowed(s, "interviews"))) return new Response("Not allowed", { status: 403 });
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return new Response("Not found", { status: 404 });
  if (!allowed(s, "hiring") && !(await isOnPanel(s.userId, id))) return new Response("Not allowed", { status: 403 });
  const [row] = await db.select({ iv: schema.interviews, name: schema.candidates.name, job: schema.jobOpenings.title })
    .from(schema.interviews)
    .innerJoin(schema.applications, eq(schema.interviews.applicationId, schema.applications.id))
    .innerJoin(schema.candidates, eq(schema.applications.candidateId, schema.candidates.id))
    .innerJoin(schema.jobOpenings, eq(schema.applications.jobId, schema.jobOpenings.id))
    .where(eq(schema.interviews.id, id));
  if (!row) return new Response("Not found", { status: 404 });
  const ics = buildIcs(interviewEvent(row.iv, row.name, row.job));
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="interview-${id}.ics"`,
      "Cache-Control": "private, no-store",
    },
  });
}
