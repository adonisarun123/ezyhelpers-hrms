import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { allowed, getSession } from "@/lib/auth";

/** A joining document (Aadhaar, PAN…) a candidate handed in. HR only. */
export async function GET(_req: Request, ctx: RouteContext<"/hiring/documents/[id]">) {
  const s = await getSession();
  if (!s || !allowed(s, "hiring")) return new Response("Not allowed", { status: 403 });
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return new Response("Not found", { status: 404 });
  const [d] = await db.select().from(schema.candidateDocuments).where(eq(schema.candidateDocuments.id, id));
  if (!d?.data) return new Response("Not found", { status: 404 });
  const name = d.fileName ?? "document";
  const inline = d.mimeType === "application/pdf" || /^image\/(png|jpeg|webp)$/.test(d.mimeType ?? "");
  const safe = name.replace(/[^\w.\- ]/g, "_");
  return new Response(new Uint8Array(d.data), {
    headers: {
      "Content-Type": inline ? d.mimeType! : "application/octet-stream",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${safe}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
