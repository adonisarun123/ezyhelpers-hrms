import type { Employee } from "@/db/schema";
import { EMPLOYMENT_TYPES, WORK_MODES } from "@/lib/employee-schema";
import { SalaryFields } from "./salary-fields";
import { SubmitButton } from "@/components/submit-button";

export function Field({
  name, label, defaultValue, type = "text", required, placeholder, hint, pattern, upper,
}: {
  name: string; label: string; defaultValue?: string | null; type?: string; required?: boolean; placeholder?: string;
  hint?: string; pattern?: string; upper?: boolean;
}) {
  return (
    <div className={type === "textarea" ? "sm:col-span-2" : ""}>
      <label className="label" htmlFor={name}>{label}{required && <span className="text-red-600"> *</span>}</label>
      {type === "textarea" ? (
        <textarea className="input min-h-20" id={name} name={name} required={required}
          defaultValue={defaultValue ?? ""} placeholder={placeholder} />
      ) : (
        <input className={`input ${upper ? "uppercase" : ""}`} id={name} name={name} type={type} required={required}
          defaultValue={defaultValue ?? ""} placeholder={placeholder} pattern={pattern} title={hint} />
      )}
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function Select({
  name, label, defaultValue, options,
}: { name: string; label: string; defaultValue: string; options: [string, string][] }) {
  return (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <select className="input" id={name} name={name} defaultValue={defaultValue}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );
}

export function Check({ name, label, defaultChecked }: { name: string; label: string; defaultChecked: boolean }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="h-4 w-4 accent-brand-600" />
      {label}
    </label>
  );
}

type E = Employee | undefined;

export function JobFields({ e }: { e: E }) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Field name="empCode" label="Employee code" defaultValue={e?.empCode} required placeholder="EH001" hint="Any short unique code" />
      <Field name="name" label="Full name" defaultValue={e?.name} required hint="As on the PAN or bank account" />
      <Field name="designation" label="Designation" defaultValue={e?.designation} placeholder="e.g. Field Helper" />
      <Field name="department" label="Department" defaultValue={e?.department} placeholder="e.g. Operations" />
      <Select name="category" label="Staff category" defaultValue={e?.category ?? "office_staff"}
        options={[["office_staff", "Office staff"], ["field_helper", "Field helper"]]} />
      <Select name="payrollStatus" label="Payroll" defaultValue={e?.payrollStatus ?? "on_payroll"}
        options={[["on_payroll", "On payroll (gets salary slips)"], ["off_payroll", "Not on payroll (no salary slips)"]]} />
      <Field name="dateOfJoining" label="Date of joining" type="date" defaultValue={e?.dateOfJoining} />
      {e?.status === "exited" && (
        <Field name="dateOfExit" label="Last working day" type="date" defaultValue={e?.dateOfExit} />
      )}
    </div>
  );
}

export type Choice = { id: number; label: string };

/** Office, employment type, work mode and reporting manager. */
export function WorkFields({ e, offices, managers }: { e: E; offices: Choice[]; managers: Choice[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Select name="employmentType" label="Employment type" defaultValue={e?.employmentType ?? "permanent"}
        options={Object.entries(EMPLOYMENT_TYPES)} />
      <Field name="probationEndDate" label="Probation ends on" type="date" defaultValue={e?.probationEndDate}
        hint="Only for staff on probation" />
      <Select name="workMode" label="Where they work" defaultValue={e?.workMode ?? "office"}
        options={Object.entries(WORK_MODES)} />
      <Select name="officeId" label="Office" defaultValue={e?.officeId ? String(e.officeId) : ""}
        options={[["", offices.length ? "Not set" : "No offices yet (add them in Settings)"], ...offices.map((o) => [String(o.id), o.label] as [string, string])]} />
      <Select name="reportingManagerId" label="Reports to" defaultValue={e?.reportingManagerId ? String(e.reportingManagerId) : ""}
        options={[["", "Nobody set"], ...managers.filter((m) => m.id !== e?.id).map((m) => [String(m.id), m.label] as [string, string])]} />
    </div>
  );
}

export function PersonalFields({ e }: { e: E }) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Field name="email" label="Official email" type="email" defaultValue={e?.email} placeholder="name@ezyhelpers.com" />
      <Field name="personalEmail" label="Personal email" type="email" defaultValue={e?.personalEmail} />
      <div className="hidden sm:block" />
      <Field name="officialPhone" label="Official phone number" type="tel" defaultValue={e?.officialPhone} placeholder="Company SIM or desk number" />
      <Field name="phone" label="Personal mobile number" type="tel" defaultValue={e?.phone} placeholder="10 digits" />
      <div className="hidden sm:block" />
      <Field name="dateOfBirth" label="Date of birth" type="date" defaultValue={e?.dateOfBirth} hint="Needed for PF" />
      <Select name="gender" label="Gender" defaultValue={e?.gender ?? ""}
        options={[["", "Not set"], ["female", "Female"], ["male", "Male"], ["other", "Other"]]} />
      <Field name="fatherOrSpouseName" label="Father's or spouse's name" defaultValue={e?.fatherOrSpouseName} hint="Asked for PF and ESI registration" />
      <Field name="address" label="Current address" type="textarea" defaultValue={e?.address} placeholder="Where they live now: house, street, area, city, PIN" />
      <Field name="permanentAddress" label="Permanent home address" type="textarea" defaultValue={e?.permanentAddress} placeholder="Native or family home: house, street, area, city, PIN" />
      <div className="space-y-4">
        <Field name="emergencyContactName" label="Emergency contact name" defaultValue={e?.emergencyContactName} />
        <Field name="emergencyContactPhone" label="Emergency contact number" type="tel" defaultValue={e?.emergencyContactPhone} />
      </div>
    </div>
  );
}

export function BankFields({ e }: { e: E }) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Field name="bankName" label="Bank name" defaultValue={e?.bankName} placeholder="e.g. HDFC Bank" />
      <Field name="bankAccount" label="Bank account number" defaultValue={e?.bankAccount} pattern="[0-9]{6,20}" hint="Digits only" />
      <Field name="bankIfsc" label="Bank IFSC" defaultValue={e?.bankIfsc} placeholder="HDFC0001234" upper
        pattern="[A-Za-z]{4}0[A-Za-z0-9]{6}" hint="11 characters, printed on the cheque book" />
      <Field name="pan" label="PAN" defaultValue={e?.pan} placeholder="ABCDE1234F" upper
        pattern="[A-Za-z]{5}[0-9]{4}[A-Za-z]" hint="10 characters, from the PAN card" />
      <Field name="uan" label="PF number (UAN)" defaultValue={e?.uan} placeholder="12 digits"
        pattern="[0-9]{12}" hint="12-digit number on the PF passbook or payslip" />
      <Field name="esiNumber" label="ESI number (IP number)" defaultValue={e?.esiNumber}
        hint="From the employee's ESI card" />
    </div>
  );
}

export function SalarySection({ e }: { e: E }) {
  return (
    <div className="space-y-4">
      <SalaryFields basic={e?.basic ?? 0} hra={e?.hra ?? 0} medical={e?.medical ?? 0} conveyance={e?.conveyance ?? 0} special={e?.special ?? 0} />
      <details className="rounded-lg border border-slate-200 p-4">
        <summary className="cursor-pointer text-sm font-medium text-slate-700">
          Deductions: PF, ESI, professional tax, income tax <span className="font-normal text-slate-500">(usually leave as is)</span>
        </summary>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Check name="pfApplicable" label="Provident Fund applies" defaultChecked={e?.pfApplicable ?? true} />
          <Check name="ptApplicable" label="Karnataka Professional Tax applies" defaultChecked={e?.ptApplicable ?? true} />
          <Check name="tdsApplicable" label="Deduct income tax (TDS, new regime)" defaultChecked={e?.tdsApplicable ?? true} />
          <Select name="esiMode" label="ESI" defaultValue={e?.esiMode ?? "auto"}
            options={[["auto", "Automatic (gross ₹21,000 or less)"], ["yes", "Always cover"], ["no", "Never cover"]]} />
        </div>
      </details>
      <details className="rounded-lg border border-slate-200 p-4">
        <summary className="cursor-pointer text-sm font-medium text-slate-700">
          Pay before this system <span className="font-normal text-slate-500">(optional, helps income tax)</span>
        </summary>
        <p className="mt-2 mb-4 text-sm text-slate-500">
          If this person was paid earlier this financial year outside this system, enter the total
          gross and TDS already paid so income tax is spread correctly.
        </p>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field name="openingFy" label="Financial year starting (e.g. 2026 for FY 2026-27)" type="number" defaultValue={e?.openingFy?.toString()} />
          <Field name="openingGross" label="Gross already paid (₹)" type="number" defaultValue={e?.openingGross?.toString()} />
          <Field name="openingTds" label="TDS already deducted (₹)" type="number" defaultValue={e?.openingTds?.toString()} />
        </div>
      </details>
    </div>
  );
}

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="card space-y-4 p-5">
      <div>
        <h2 className="font-semibold">{title}</h2>
        {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

/** Full form used when adding a new employee. */
export function EmployeeForm({
  employee, action, submitLabel, offices, managers,
}: { employee?: Employee; action: (fd: FormData) => Promise<void>; submitLabel: string; offices: Choice[]; managers: Choice[] }) {
  const e = employee;
  return (
    <form action={action} className="space-y-6">
      <Card title="Job" subtitle="Fields marked * are required. Everything else can be added later.">
        <JobFields e={e} />
      </Card>
      <Card title="Work status" subtitle="Employment type, where they work and who they report to.">
        <WorkFields e={e} offices={offices} managers={managers} />
      </Card>
      <Card title="Salary" subtitle="Only used for staff on payroll."><SalarySection e={e} /></Card>
      <Card title="Bank and ID numbers" subtitle="Needed for salary transfer and the PF / ESI files. Leave blank if you don't have them yet.">
        <BankFields e={e} />
      </Card>
      <Card title="Personal and contact"><PersonalFields e={e} /></Card>
      <div className="flex gap-3">
        <SubmitButton pendingText="Saving…">{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}
