import type { Employee } from "@/db/schema";
import { SalaryFields } from "./salary-fields";
import { SubmitButton } from "@/components/submit-button";

function Field({
  name, label, defaultValue, type = "text", required, placeholder,
}: {
  name: string; label: string; defaultValue?: string | null; type?: string; required?: boolean; placeholder?: string;
}) {
  return (
    <div>
      <label className="label" htmlFor={name}>{label}{required && " *"}</label>
      <input className="input" id={name} name={name} type={type} required={required}
        defaultValue={defaultValue ?? ""} placeholder={placeholder} />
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
        <h2 className="font-semibold">Basic details</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field name="empCode" label="Employee code" defaultValue={e?.empCode} required placeholder="EH001" />
          <Field name="name" label="Full name" defaultValue={e?.name} required />
          <Field name="designation" label="Designation" defaultValue={e?.designation} />
          <Field name="department" label="Department" defaultValue={e?.department} />
          <Field name="email" label="Email" type="email" defaultValue={e?.email} />
          <Field name="phone" label="Phone" defaultValue={e?.phone} />
          <Field name="dateOfJoining" label="Date of joining" type="date" defaultValue={e?.dateOfJoining} />
          <Field name="dateOfBirth" label="Date of birth" type="date" defaultValue={e?.dateOfBirth} />
          <Field name="dateOfExit" label="Date of exit" type="date" defaultValue={e?.dateOfExit} />
          <Select name="category" label="Staff category" defaultValue={e?.category ?? "office_staff"}
            options={[["office_staff", "Office staff"], ["field_helper", "Field helper"]]} />
          <Select name="payrollStatus" label="Payroll" defaultValue={e?.payrollStatus ?? "on_payroll"}
            options={[["on_payroll", "On payroll (gets salary slips)"], ["off_payroll", "Not on payroll (no salary slips)"]]} />
          <Select name="status" label="Status" defaultValue={e?.status ?? "active"}
            options={[["active", "Active"], ["exited", "Exited"]]} />
        </div>
      </section>

      <section className="card space-y-4 p-5">
        <h2 className="font-semibold">Statutory and bank</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field name="pan" label="PAN" defaultValue={e?.pan} placeholder="ABCDE1234F" />
          <Field name="uan" label="UAN (PF)" defaultValue={e?.uan} placeholder="12 digits" />
          <Field name="esiNumber" label="ESI IP number" defaultValue={e?.esiNumber} />
          <Field name="bankAccount" label="Bank account number" defaultValue={e?.bankAccount} />
          <Field name="bankIfsc" label="IFSC" defaultValue={e?.bankIfsc} placeholder="HDFC0001234" />
        </div>
      </section>

      <section className="card space-y-4 p-5">
        <div>
          <h2 className="font-semibold">Salary structure</h2>
          <p className="text-sm text-slate-500">Only used for staff on payroll.</p>
        </div>
        <SalaryFields basic={e?.basic ?? 0} hra={e?.hra ?? 0} special={e?.special ?? 0} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Check name="pfApplicable" label="Provident Fund applies" defaultChecked={e?.pfApplicable ?? true} />
          <Check name="ptApplicable" label="Karnataka Professional Tax applies" defaultChecked={e?.ptApplicable ?? true} />
          <Check name="tdsApplicable" label="Deduct income tax (TDS, new regime)" defaultChecked={e?.tdsApplicable ?? true} />
          <Select name="esiMode" label="ESI" defaultValue={e?.esiMode ?? "auto"}
            options={[["auto", "Automatic (gross ₹21,000 or less)"], ["yes", "Always cover"], ["no", "Never cover"]]} />
        </div>
      </section>

      <section className="card space-y-4 p-5">
        <div>
          <h2 className="font-semibold">Opening balances (optional)</h2>
          <p className="text-sm text-slate-500">
            If this person was paid earlier in the financial year outside this system, enter the total
            gross and TDS already paid so income tax is spread correctly.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field name="openingFy" label="Financial year starting (e.g. 2026 for FY 2026-27)" type="number" defaultValue={e?.openingFy?.toString()} />
          <Field name="openingGross" label="Gross already paid (₹)" type="number" defaultValue={e?.openingGross?.toString()} />
          <Field name="openingTds" label="TDS already deducted (₹)" type="number" defaultValue={e?.openingTds?.toString()} />
        </div>
      </section>

      <div className="flex gap-3">
        <SubmitButton pendingText="Saving…">{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}
