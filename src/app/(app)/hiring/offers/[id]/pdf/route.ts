import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSession } from "@/lib/auth";
import { renderOfferPdf } from "@/lib/hiring/offer-pdf";

export async function GET(_req: Request, ctx: RouteContext<"/hiring/offers/[id]/pdf">) {
  const s = await getSession();
  if (!s || s.role !== "hr_admin") return new Response("Not allowed", { status: 403 });
  const id = Number((await ctx.params).id);
  const [row] = await db.select({ o: schema.offers, c: schema.candidates, j: schema.jobOpenings }).from(schema.offers)
    .innerJoin(schema.applications, eq(schema.offers.applicationId, schema.applications.id))
    .innerJoin(schema.candidates, eq(schema.applications.candidateId, schema.candidates.id))
    .innerJoin(schema.jobOpenings, eq(schema.applications.jobId, schema.jobOpenings.id))
    .where(eq(schema.offers.id, id));
  if (!row) return new Response("Not found", { status: 404 });
  const bytes = await renderOfferPdf({
    name: row.c.name, designation: row.o.designation, ctcAnnual: row.o.ctcAnnual, joiningDate: row.o.joiningDate,
    expiresOn: row.o.expiresOn, location: row.j.location, notes: row.o.notes, issuedOn: row.o.createdAt,
  });
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="Offer-${row.c.name.replace(/[^\w]+/g, "-")}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
