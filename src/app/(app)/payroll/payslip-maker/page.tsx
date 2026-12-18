import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { PageHeader } from "@/components/page-header";
import { PayslipMaker, type MakerEmployee, type MakerRates } from "@/components/payslip-maker";
import { requirePermission } from "@/lib/auth";
import { todayIst } from "@/lib/dates";
import { getStatutorySettings, missingRates } from "@/lib/settings";

export default async function PayslipMakerPage({ searchParams }: PageProps<"/payroll/payslip-maker">) {
  await requirePermission("payroll");
  const sp = await searchParams;
  const pre = Number(Array.isArray(sp.employee) ? sp.employee[0] : sp.employee) || null;
  const s = await getStatutorySettings();
  const rows = await db.select().from(schema.employees).orderBy(asc(schema.employees.name));
  const employees: MakerEmployee[] = rows.map((e) => ({
    id: e.id, name: e.name, empCode: e.empCode, designation: e.designation ?? "", pan: e.pan ?? "", uan: e.uan ?? "",
    bankAccount: e.bankAccount ?? "", left: e.status === "exited", dateOfBirth: e.dateOfBirth,
    basic: e.basic, hra: e.hra, medical: e.medical, conveyance: e.conveyance, special: e.special,
    pfApplicable: e.pfApplicable, esiMode: e.esiMode, ptApplicable: e.ptApplicable,
  }));
  const rates: MakerRates | null = missingRates(s).length ? null : {
    pf: {
      employeeRate: s.pfEmployeePct! / 100, employerRate: s.pfEmployerPct! / 100, epsRate: s.pfEpsPct! / 100,
      edliRate: s.pfEdliPct! / 100, adminRate: s.pfAdminPct! / 100, epsAgeLimit: s.pfEpsAgeLimit!, wageCeiling: s.pfWageCeiling!,
    },
    newCeiling: s.pfNewWageCeiling, newCeilingFrom: s.pfNewCeilingFrom,
    esi: { wageLimit: s.esiWageLimit!, employeeRate: s.esiEmployeePct! / 100, employerRate: s.esiEmployerPct! / 100 },
    pt: { threshold: s.ptThreshold!, monthly: s.ptMonthly!, february: s.ptFebruary! },
  };
  const today = todayIst();

  return (
    <div>
      <PageHeader back={{ href: "/payroll", label: "Payroll" }} title="Payslip maker"
        subtitle="Make a payslip PDF for one person and one month, for example a final settlement, a past month, or someone not on payroll. Nothing here changes payroll." />
      <PayslipMaker employees={employees} rates={rates} defaultPeriod={today.slice(0, 7)} preselect={pre} />
    </div>
  );
}
