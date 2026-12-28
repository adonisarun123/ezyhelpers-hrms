import { sessionWith } from "@/lib/auth";
import { isReportKind } from "@/lib/reports/build";
import { reportEmail } from "@/lib/reports/service";

/** A report exactly as it would be emailed now, shown in the browser. */
export async function GET(_req: Request, ctx: RouteContext<"/settings/emails/preview/[kind]">) {
  if (!(await sessionWith("settings"))) return new Response("Not found", { status: 404 });
  const { kind } = await ctx.params;
  if (!isReportKind(kind)) return new Response("Not found", { status: 404 });
  const { html } = await reportEmail(kind);
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" } });
}
