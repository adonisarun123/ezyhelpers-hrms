import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { sessionWith } from "@/lib/auth";
import { linkBase, linkToken } from "@/lib/santa/service";

/** Names, contacts, reply and private link per person, for mail merge. Never includes who gives to whom. */
export async function GET(_req: Request, ctx: RouteContext<"/secret-santa/[id]/links.csv">) {
  if (!(await sessionWith("santa"))) return new Response("Not found", { status: 404 });
  const id = Number((await ctx.params).id);
  const P = schema.santaParticipants, emp = schema.employees;
  const e = Number.isInteger(id) ? await db.query.santaEvents.findFirst({ where: eq(schema.santaEvents.id, id) }) : undefined;
  if (!e) return new Response("Not found", { status: 404 });
  const rows = await db.select({ p: P, phone: emp.phone, email: emp.email, code: emp.empCode }).from(P)
    .leftJoin(emp, eq(emp.id, P.employeeId)).where(eq(P.eventId, id)).orderBy(asc(P.name));
  const base = await linkBase();
  // Spreadsheet apps run cells starting with = + - @ as formulas; prefix them so they stay text.
  const cell = (v: unknown) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [["Employee code", "Name", "Department", "Email", "Mobile", "Reply", "Private link"].join(",")];
  for (const r of rows) {
    if (r.p.rsvp === "removed") continue;
    lines.push([r.code, r.p.name, r.p.department, r.email, r.phone, r.p.rsvp, `${base}/santa/${linkToken(r.p)}`].map(cell).join(","));
  }
  const name = e.name.replace(/[^\w-]+/g, "-").replace(/^-|-$/g, "") || "secret-santa";
  return new Response("\uFEFF" + lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}-links.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
