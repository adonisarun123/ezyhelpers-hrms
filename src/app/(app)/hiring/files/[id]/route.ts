import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSession } from "@/lib/auth";

/** Shows a stored CV in the browser (PDFs open inline, other files download). */
export async function GET(_req: Request, ctx: RouteContext<"/hiring/files/[id]">) {
  const s = await getSession();
  if (!s || s.role !== "hr_admin") return new Response("Not allowed", { status: 403 });
  const id = Number((await ctx.params).id);
  const [f] = await db.select().from(schema.candidateFiles).where(eq(schema.candidateFiles.id, id));
  if (!f) return new Response("Not found", { status: 404 });
  const inline = f.mimeType === "application/pdf" || /\.pdf$/i.test(f.fileName);
  const safe = f.fileName.replace(/[^\w.\- ]/g, "_");
  return new Response(new Uint8Array(f.data), {
    headers: {
      "Content-Type": inline ? "application/pdf" : "application/octet-stream",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${safe}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
