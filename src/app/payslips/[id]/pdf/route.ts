import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { allowed, getSession } from "@/lib/auth";
import { renderPayslipPdf } from "@/lib/payslip-pdf";

export async function GET(_req: Request, ctx: RouteContext<"/payslips/[id]/pdf">) {
  const session = await getSession();
  if (!session) return new Response("Sign in required", { status: 401 });
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return new Response("Not found", { status: 404 });

  const payslip = await db.query.payslips.findFirst({ where: eq(schema.payslips.id, id) });
  if (!payslip) return new Response("Not found", { status: 404 });
  const run = await db.query.payrollRuns.findFirst({ where: eq(schema.payrollRuns.id, payslip.runId) });
  if (!run) return new Response("Not found", { status: 404 });

  const isAdmin = allowed(session, "payroll");
  const isOwn = session.employeeId === payslip.employeeId && run.status === "finalized";
  if (!isAdmin && !isOwn) return new Response("Not found", { status: 404 });

  const bytes = await renderPayslipPdf(payslip, run);
  const file = `payslip-${payslip.empCode}-${run.year}-${String(run.month).padStart(2, "0")}.pdf`;
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${file}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
