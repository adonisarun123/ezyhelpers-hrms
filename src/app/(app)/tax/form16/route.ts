import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSession } from "@/lib/auth";
import { renderForm16Pdf } from "@/lib/form16-pdf";
import { getStatutorySettings } from "@/lib/settings";
import { form16For, type Form16 } from "@/lib/tax";

/** Draft Form 16 Part B for one employee (?employee=) or everyone on payroll with TDS. */
export async function GET(req: Request) {
  const session = await getSession();
  if (session?.role !== "hr_admin") return new Response("Not found", { status: 404 });
  const url = new URL(req.url);
  const fy = Number(url.searchParams.get("fy"));
  if (!Number.isInteger(fy) || fy < 2020 || fy > 2100) return new Response("Choose a financial year", { status: 400 });
  const one = Number(url.searchParams.get("employee"));
  const ids = one
    ? [one]
    : (await db.select({ id: schema.employees.id, code: schema.employees.empCode, tds: schema.employees.tdsApplicable })
        .from(schema.employees).where(eq(schema.employees.payrollStatus, "on_payroll")))
        .filter((e) => e.tds).sort((a, b) => a.code.localeCompare(b.code)).map((e) => e.id);
  const items = (await Promise.all(ids.map((id) => form16For(id, fy))))
    .filter((f): f is Form16 => !!f && (f.months.length > 0 || f.openingGross > 0));
  const bytes = await renderForm16Pdf(items, await getStatutorySettings());
  const tag = items.length === 1 ? `-${items[0].employee.empCode}` : "";
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="Form16-PartB-DRAFT-FY${fy}-${String(fy + 1).slice(2)}${tag}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
