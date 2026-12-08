import { PDFDocument } from "pdf-lib";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSession } from "@/lib/auth";
import { renderPayslipPdf } from "@/lib/payslip-pdf";

/** Every payslip of a run in one PDF, one page each, for printing or sharing. */
export async function GET(_req: Request, ctx: RouteContext<"/payroll/[id]/payslips">) {
  const session = await getSession();
  if (session?.role !== "hr_admin") return new Response("Not found", { status: 404 });
  const id = Number((await ctx.params).id);
  const run = Number.isInteger(id) ? await db.query.payrollRuns.findFirst({ where: eq(schema.payrollRuns.id, id) }) : null;
  if (!run) return new Response("Not found", { status: 404 });
  const slips = await db.select().from(schema.payslips).where(eq(schema.payslips.runId, id)).orderBy(asc(schema.payslips.empCode));

  const out = await PDFDocument.create();
  for (const s of slips) {
    const one = await PDFDocument.load(await renderPayslipPdf(s, run));
    for (const page of await out.copyPages(one, one.getPageIndices())) out.addPage(page);
  }
  const bytes = await out.save();
  const tag = run.status === "finalized" ? "" : "-DRAFT";
  const file = `Payslips-${run.year}-${String(run.month).padStart(2, "0")}${tag}.pdf`;
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
