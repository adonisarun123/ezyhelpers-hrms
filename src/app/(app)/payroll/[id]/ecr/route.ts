import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSession } from "@/lib/auth";
import { buildEcr } from "@/lib/statutory-files";

export async function GET(_req: Request, ctx: RouteContext<"/payroll/[id]/ecr">) {
  const session = await getSession();
  if (session?.role !== "hr_admin") return new Response("Not found", { status: 404 });
  const id = Number((await ctx.params).id);
  const run = Number.isInteger(id) ? await db.query.payrollRuns.findFirst({ where: eq(schema.payrollRuns.id, id) }) : null;
  if (!run) return new Response("Not found", { status: 404 });
  const slips = await db.select().from(schema.payslips).where(eq(schema.payslips.runId, id)).orderBy(asc(schema.payslips.empCode));
  const { text } = buildEcr(slips);
  const tag = run.status === "finalized" ? "" : "-DRAFT";
  const file = `ECR-${run.year}-${String(run.month).padStart(2, "0")}${tag}.txt`;
  return new Response(text, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
