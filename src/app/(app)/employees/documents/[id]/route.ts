import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { sessionWith } from "@/lib/auth";
import { opensInline } from "@/lib/employee-docs";

/** Opens a document stored on an employee's record (HR only). */
export async function GET(_req: Request, ctx: RouteContext<"/employees/documents/[id]">) {
  const s = await sessionWith("employees");
  if (!s) return new Response("Not found", { status: 404 });
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return new Response("Not found", { status: 404 });
  const [d] = await db.select().from(schema.employeeDocuments).where(eq(schema.employeeDocuments.id, id));
  if (!d) return new Response("Not found", { status: 404 });
  const inline = opensInline(d.mimeType);
  const safe = d.fileName.replace(/[^\w.\- ]/g, "_");
  return new Response(new Uint8Array(d.data), {
    headers: {
      "Content-Type": inline ? d.mimeType : "application/octet-stream",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${safe}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
