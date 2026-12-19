import Link from "next/link";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { PageHeader } from "@/components/page-header";
import { requirePermission } from "@/lib/auth";
import { EMPLOYMENT_TYPES, WORK_MODES } from "@/lib/employee-schema";
import { categoryLabel } from "@/lib/format";
import { dmy, maskPan, maskTail } from "@/lib/mask";

type Item = [label: string, value: string | null | undefined];

function Section({ title, items }: { title: string; items: Item[] }) {
  return (
    <section className="card p-5">
      <h2 className="mb-4 font-semibold">{title}</h2>
      <dl className="grid gap-4 text-sm sm:grid-cols-2">
        {items.map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-slate-500">{k}</dt>
            <dd className={`mt-0.5 whitespace-pre-line ${v ? "font-medium text-slate-900" : "text-slate-400"}`}>{v || "Not given"}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const GENDER: Record<string, string> = { female: "Female", male: "Male", other: "Other" };

/** The employee's own record, read-only. Only HR edits it; staff can only change their password. */
export default async function MyProfile() {
  const session = await requirePermission("self");
  const e = await db.query.employees.findFirst({ where: eq(schema.employees.id, session.employeeId!) });
  if (!e) return <p className="text-sm text-slate-500">This login is not linked to an employee record.</p>;
  const [office, manager] = await Promise.all([
    e.officeId ? db.query.offices.findFirst({ where: eq(schema.offices.id, e.officeId) }) : null,
    e.reportingManagerId ? db.query.employees.findFirst({ where: eq(schema.employees.id, e.reportingManagerId) }) : null,
  ]);
  const employment = EMPLOYMENT_TYPES[e.employmentType as keyof typeof EMPLOYMENT_TYPES] ?? e.employmentType;

  return (
    <div className="space-y-6">
      <PageHeader title="My profile" subtitle={[e.name, e.empCode].join(" · ")}
        actions={<Link className="btn-secondary" href="/account">Change password</Link>} />
      <div className="rounded-lg border border-brand-100 bg-brand-50 p-4 text-sm text-brand-900">
        You can view your details here but not change them. If something is wrong or out of date, tell HR and they will update it.
      </div>
      <Section title="Job" items={[
        ["Employee code", e.empCode],
        ["Designation", e.designation],
        ["Department", e.department],
        ["Staff type", categoryLabel(e.category)],
        ["Date of joining", dmy(e.dateOfJoining)],
        ["Employment", e.employmentType === "probation" && e.probationEndDate ? `${employment} until ${dmy(e.probationEndDate)}` : employment],
        ["Works", WORK_MODES[e.workMode as keyof typeof WORK_MODES] ?? e.workMode],
        ["Office", office ? [office.name, office.city].filter(Boolean).join(", ") : null],
        ["Reports to", manager?.name],
      ]} />
      <Section title="Personal and contact" items={[
        ["Official email", e.email],
        ["Personal email", e.personalEmail],
        ["Official phone", e.officialPhone],
        ["Personal mobile", e.phone],
        ["Date of birth", dmy(e.dateOfBirth)],
        ["Gender", e.gender ? GENDER[e.gender] ?? e.gender : null],
        ["Father's or spouse's name", e.fatherOrSpouseName],
        ["Current address", e.address],
        ["Permanent address", e.permanentAddress],
        ["Emergency contact", [e.emergencyContactName, e.emergencyContactPhone].filter(Boolean).join(", ") || null],
      ]} />
      <Section title="Bank and government IDs" items={[
        ["Bank", e.bankName],
        ["Account number", maskTail(e.bankAccount)],
        ["IFSC", e.bankIfsc],
        ["PAN", maskPan(e.pan)],
        ["PF number (UAN)", maskTail(e.uan)],
        ["ESI number", maskTail(e.esiNumber)],
      ]} />
      <p className="text-xs text-slate-500">Numbers are partly hidden for your safety. Your salary is on your payslips.</p>
    </div>
  );
}
