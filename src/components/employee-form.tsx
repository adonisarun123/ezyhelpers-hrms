import type { Employee } from "@/db/schema";
import { SalaryFields } from "./salary-fields";
import { SubmitButton } from "@/components/submit-button";

function Field({
  name, label, defaultValue, type = "text", required, placeholder, hint, pattern, upper,
}: {
  name: string; label: string; defaultValue?: string | null; type?: string; required?: boolean; placeholder?: string;
  hint?: string; pattern?: string; upper?: boolean;
}) {
  return (
    <div>
      <label className="label" htmlFor={name}>{label}{required && <span className="text-red-600"> *</span>}</label>
      <input className={`input ${upper ? "uppercase" : ""}`} id={name} name={name} type={type} required={required}
        defaultValue={defaultValue ?? ""} placeholder={placeholder} pattern={pattern} title={hint} />
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

function Select({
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

function Check({ name, label, defaultChecked }: { name: string; label: string; defaultChecked: boolean }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="h-4 w-4 accent-brand-600" />
      {label}
    </label>
  );
}

export function EmployeeForm({
  employee, action, submitLabel,
}: { employee?: Employee; action: (fd: FormData) => Promise<void>; submitLabel: string }) {
  const e = employee;
  return (
    <form action={action} className="space-y-6">
      <section className="card space-y-4 p-5">
        <div>
          <h2 className="font-semibold">Basic details</h2>
          <p className="text-sm text-slate-500">Fields marked <span className="text-red-600">*</span> are required. Everything else can be added later.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field name="empCode" label="Employee code" defaultValue={e?.empCode} required placeholder="EH001" hint="Any short unique code" />
          <Field name="name" label="Full name" defaultValue={e?.name} required />
          <Field name="designation" label="Designation" defaultValue={e?.designation} />
          <Field name="department" label="Department" defaultValue={e?.department} />
          <Field name="email" label="Email" type="email" defaultValue={e?.email} />
          <Field name="phone" label="Phone" defaultValue={e?.phone} />
          <Field name="dateOfJoining" label="Date of joining" type="date" defaultValue={e?.dateOfJoining} />
          <Field name="dateOfBirth" label="Date of birth" type="date" defaultValue={e?.dateOfBirth} />
          <Field name="dateOfExit" label="Last working day" type="date" defaultValue={e?.dateOfExit} hint="Only if they have left" />
          <Select name="category" label="Staff category" defaultValue={e?.category ?? "office_staff"}
            options={[["office_staff", "Office staff"], ["field_helper", "Field helper"]]} />
          <Select name="payrollStatus" label="Payroll" defaultValue={e?.payrollStatus ?? "on_payroll"}
            options={[["on_payroll", "On payroll (gets salary slips)"], ["off_payroll", "Not on payroll (no salary slips)"]]} />
          <Select name="status" label="Status" defaultValue={e?.status ?? "active"}
            options={[["active", "Active"], ["exited", "Exited"]]} />
        </div>
      </section>

      <section className="card space-y-4 p-5">
        <div>
          <h2 className="font-semibold">ID and bank details</h2>
          <p className="text-sm text-slate-500">Needed for salary transfer and the PF / ESI files. Leave blank if you don&apos;t have them yet.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field name="pan" label="PAN" defaultValue={e?.pan} placeholder="ABCDE1234F" upper
            pattern="[A-Za-z]{5}[0-9]{4}[A-Za-z]" hint="10 characters, from the PAN card" />
          <Field name="uan" label="PF number (UAN)" defaultValue={e?.uan} placeholder="12 digits"
            pattern="[0-9]{12}" hint="12-digit number on the PF passbook or payslip" />
          <Field name="esiNumber" label="ESI number (IP number)" defaultValue={e?.esiNumber}
            hint="From the employee's ESI card" />
          <Field name="bankAccount" label="Bank account number" defaultValue={e?.bankAccount} pattern="[0-9]{6,20}" hint="Digits only" />
          <Field name="bankIfsc" label="Bank IFSC" defaultValue={e?.bankIfsc} placeholder="HDFC0001234" upper
            pattern="[A-Za-z]{4}0[A-Za-z0-9]{6}" hint="11 characters, printed on the cheque book" />
        </div>
      </section>

      <section className="card space-y-4 p-5">
        <div>
          <h2 className="font-semibold">Salary</h2>
          <p className="text-sm text-slate-500">Only used for staff on payroll.</p>
        </div>
        <SalaryFields basic={e?.basic ?? 0} hra={e?.hra ?? 0} special={e?.special ?? 0} />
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
      </section>

      <details className="card p-5">
        <summary className="cursor-pointer font-semibold">
          Pay before this system <span className="text-sm font-normal text-slate-500">(optional, helps income tax)</span>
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

      <div className="flex gap-3">
        <SubmitButton pendingText="Saving…">{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}
