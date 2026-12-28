import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { sessionWith } from "@/lib/auth";
import { dateTime, labelsFor } from "@/lib/events/rules";
import { audienceWhere } from "@/lib/events/service";

/** Everyone's reply, plus the people who haven't replied, for Excel. */
export async function GET(_req: Request, ctx: RouteContext<"/events/[id]/replies.csv">) {
  if (!(await sessionWith("events"))) return new Response("Not found", { status: 404 });
  const id = Number((await ctx.params).id);
  const R = schema.companyEventResponses, emp = schema.employees;
  const e = Number.isInteger(id) ? await db.query.companyEvents.findFirst({ where: eq(schema.companyEvents.id, id) }) : undefined;
  if (!e) return new Response("Not found", { status: 404 });
  const replies = await db.select({ r: R, code: emp.empCode, department: emp.department }).from(R)
    .leftJoin(emp, eq(emp.id, R.employeeId)).where(eq(R.eventId, id)).orderBy(asc(R.name));
  const replied = new Set(replies.map((x) => x.r.employeeId));
  const waiting = (await db.select({ id: emp.id, code: emp.empCode, name: emp.name, department: emp.department }).from(emp).where(audienceWhere(e)).orderBy(asc(emp.name)))
    .filter((p) => !replied.has(p.id));
  // Spreadsheet apps run cells starting with = + - @ as formulas; prefix them so they stay text.
  const cell = (v: unknown) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [
    ["Employee code", "Name", "Department", "Reply", "Note", "Replied on"],
    ...replies.map(({ r, code, department }) => [code ?? "Not on staff list", r.name, department, labelsFor(e.choices, r.choiceIds), r.comment, dateTime(r.updatedAt)]),
    ...waiting.map((p) => [p.code, p.name, p.department, "No reply yet", "", ""]),
  ].map((l) => l.map(cell).join(","));
  const name = e.title.replace(/[^\w-]+/g, "-").replace(/^-|-$/g, "") || "event";
  return new Response("\uFEFF" + lines.join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}-replies.csv"`, "Cache-Control": "private, no-store" },
  });
}
