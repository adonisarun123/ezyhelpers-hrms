import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { DeclarationForm } from "@/components/declaration-form";
import { Flash } from "@/components/flash";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { requirePermission } from "@/lib/auth";
import { currentFy, fyLabel, regimeEstimate, toDeclaration } from "@/lib/tax";
import { decideDeclaration, saveDeclaration } from "../../actions";

export default async function ReviewDeclaration({ params, searchParams }: PageProps<"/tax/declarations/[employeeId]">) {
  await requirePermission("tax");
  const id = Number((await params).employeeId);
  const sp = await searchParams;
  const fy = Number(sp.fy) || currentFy();
  const employee = Number.isInteger(id) ? await db.query.employees.findFirst({ where: eq(schema.employees.id, id) }) : null;
  if (!employee) notFound();
  const d = await db.query.taxDeclarations.findFirst({
    where: and(eq(schema.taxDeclarations.employeeId, id), eq(schema.taxDeclarations.fyStart, fy)),
  });
  const estimate = await regimeEstimate(employee, fy, toDeclaration(d));

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader back={{ href: `/tax?fy=${fy}`, label: "Income tax" }} title={`${employee.name}: ${fyLabel(fy)} declaration`}
        subtitle={d ? (d.status === "submitted" ? "Waiting for your review." : d.status === "approved" ? "Approved. Payroll uses it." : "Sent back to the employee.") : "Nothing submitted yet. You can fill it in for them."} />
      <Flash error={sp.error} ok={sp.ok} />
      {d?.employeeNote && <p className="rounded-lg bg-slate-50 p-3 text-sm">Employee&apos;s note: {d.employeeNote}</p>}
      {d?.status === "submitted" && (
        <section className="card space-y-3 border-amber-200 p-5">
          <h2 className="font-semibold">Review</h2>
          <p className="text-sm text-slate-600">Check the amounts look sensible. Ask for receipts before the end of the year.</p>
          <form className="flex flex-wrap items-end gap-3" action={decideDeclaration.bind(null, d.id, true)}>
            <div className="grow">
              <label className="label" htmlFor="hrNote">Note to the employee (needed if you send it back)</label>
              <input className="input" id="hrNote" name="hrNote" maxLength={500} />
            </div>
            <SubmitButton pendingText="Approving…">Approve</SubmitButton>
            <SubmitButton className="btn-secondary" formAction={decideDeclaration.bind(null, d.id, false)} pendingText="Sending back…">Send back</SubmitButton>
          </form>
        </section>
      )}
      <section className="space-y-3">
        <h2 className="font-semibold">{d ? "Edit the declaration" : "Fill in for the employee"}</h2>
        <DeclarationForm action={saveDeclaration.bind(null, id, fy)} initial={d ?? null} estimate={estimate} admin />
      </section>
    </div>
  );
}
