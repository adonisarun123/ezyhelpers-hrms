import { sessionWith } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { periodLabel } from "@/lib/format";
import { MakerSchema, makerTotals } from "@/lib/payslip-maker";
import { renderPayslipDoc } from "@/lib/payslip-pdf";

/** Makes a one-off payslip PDF from what HR typed in the payslip maker. Nothing is saved to payroll. */
export async function POST(req: Request) {
  const session = await sessionWith("payroll");
  if (!session) return new Response("Not found", { status: 404 });
  const fd = await req.formData();
  let parsed;
  try {
    parsed = MakerSchema.safeParse(JSON.parse(String(fd.get("data") ?? "")));
  } catch {
    return new Response("The payslip details could not be read. Go back and try again.", { status: 400 });
  }
  if (!parsed.success) return new Response(parsed.error.issues[0].message, { status: 400 });
  const m = parsed.data;
  const t = makerTotals(m);
  if (t.net < 0) return new Response("Deductions are more than the pay. Go back and check the amounts.", { status: 400 });
  const [y, mo] = m.period.split("-").map(Number);
  const dash = (v: string) => v || "-";
  const bytes = await renderPayslipDoc({
    period: periodLabel(y, mo),
    empCode: m.empCode || "NA",
    details: [
      ["Employee", m.name],
      ["Employee code", dash(m.empCode)],
      ["Designation", dash(m.designation)],
      ["PAN", dash(m.pan.toUpperCase())],
      ["UAN", dash(m.uan)],
      ["Bank account", m.bankAccount ? `XXXX${m.bankAccount.slice(-4)}` : "-"],
      ["Days in month", String(m.daysInMonth)],
      ["Paid days", String(m.daysInMonth - m.lopDays)],
      ["Loss of pay days", String(m.lopDays)],
    ],
    earnings: m.earnings.filter(([, v]) => v > 0),
    deductions: m.deductions.filter(([, v]) => v > 0),
    gross: t.gross,
    totalDeductions: t.totalDeductions,
    reimbursement: m.reimbursement,
    net: t.net,
    employer: m.employer.filter(([, v]) => v > 0),
    footnote: m.note || undefined,
  });
  await audit("create", "payslip", m.empCode || m.name, `Made a one-off payslip for ${m.name}, ${periodLabel(y, mo)} (take-home ${t.net})`,
    { employeeId: m.employeeId, period: m.period, gross: t.gross, net: t.net });
  const file = `Payslip-${(m.empCode || m.name).replace(/[^A-Za-z0-9-]+/g, "_")}-${m.period}.pdf`;
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
