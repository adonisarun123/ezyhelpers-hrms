"use client";
import { useEffect, useState } from "react";
import { SubmitButton } from "./submit-button";

export type InputRow = {
  employeeId: number;
  name: string;
  code: string;
  category: string;
  daysInMonth: number;
  lop: number;
  attendanceLop: number | null;
  /** Attendance breakdown for the pay period, e.g. "Present 22 · Absent 2". */
  attendanceNote?: string | null;
  incentive: number;
  reimbursement: number;
  recovery: number;
  note: string;
};

const DIRTY_EVENT = "payroll-inputs-dirty";

/**
 * The one table HR fills in each month: unpaid days and one-off amounts.
 * Tracks unsaved edits so HR cannot finalize or leave with changes unsaved.
 */
export function PayrollInputs({
  rows, saveAction, reloadAction,
}: {
  rows: InputRow[];
  saveAction: (fd: FormData) => Promise<void>;
  reloadAction: (fd: FormData) => Promise<void>;
}) {
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent(DIRTY_EVENT, { detail: dirty }));
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const money = (name: string, value: number, label: string) => (
    <input
      className="input w-28 text-right"
      type="number"
      inputMode="numeric"
      min={0}
      step={1}
      name={name}
      defaultValue={value || ""}
      placeholder="0"
      aria-label={label}
    />
  );

  return (
    <form action={saveAction} onChange={() => setDirty(true)} onSubmit={() => setDirty(false)}>
      <div className="overflow-x-auto">
        <table className="table whitespace-nowrap">
          <thead>
            <tr>
              <th>Employee</th>
              <th title="Days without pay: absences, unpaid leave, half days count as 0.5">Unpaid days</th>
              <th className="text-right" title="Taxable one-time pay for this month">Bonus / incentive ₹</th>
              <th className="text-right" title="Expenses paid back to the employee. Not taxed.">Reimbursement ₹</th>
              <th className="text-right" title="Salary advance or loan being paid back, or any other deduction">Advance recovery ₹</th>
              <th>Note on payslip</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const differs = r.attendanceLop !== null && r.attendanceLop !== r.lop;
              return (
                <tr key={r.employeeId}>
                  <td>
                    <div className="font-medium">{r.name}</div>
                    <div className="text-xs text-slate-500">{r.code} · {r.category}</div>
                    {r.attendanceNote && <div className="mt-0.5 text-xs text-slate-500">{r.attendanceNote}</div>}
                  </td>
                  <td>
                    <input
                      className="input w-20"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step={0.5}
                      max={r.daysInMonth}
                      name={`lop_${r.employeeId}`}
                      defaultValue={r.lop}
                      aria-label={`Unpaid days for ${r.name}`}
                    />
                    {differs && (
                      <div className="mt-1 text-xs text-amber-700">Attendance says {r.attendanceLop}</div>
                    )}
                  </td>
                  <td className="text-right">{money(`inc_${r.employeeId}`, r.incentive, `Bonus for ${r.name}`)}</td>
                  <td className="text-right">{money(`rei_${r.employeeId}`, r.reimbursement, `Reimbursement for ${r.name}`)}</td>
                  <td className="text-right">{money(`rec_${r.employeeId}`, r.recovery, `Advance recovery for ${r.name}`)}</td>
                  <td>
                    <input
                      className="input w-48"
                      name={`note_${r.employeeId}`}
                      defaultValue={r.note}
                      maxLength={200}
                      placeholder="e.g. Diwali bonus"
                      aria-label={`Note for ${r.name}`}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div
        className={`flex flex-wrap items-center gap-3 border-t border-slate-200 px-5 py-4 ${
          dirty ? "sticky bottom-0 z-10 bg-amber-50" : "bg-white"
        } rounded-b-xl`}
      >
        <SubmitButton pendingText="Saving and calculating…">Save and calculate</SubmitButton>
        <SubmitButton className="btn-secondary" formAction={reloadAction} pendingText="Reloading…"
          confirm={dirty ? "Reload unpaid days from attendance? Unsaved changes in this table will be lost." : undefined}>
          Reload unpaid days from attendance
        </SubmitButton>
        {dirty && <span className="text-sm font-medium text-amber-800">You have unsaved changes.</span>}
      </div>
    </form>
  );
}

/** Finalize button that waits until the inputs table has been saved. */
export function FinalizeButton({ action }: { action: () => Promise<void> }) {
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    const on = (e: Event) => setDirty((e as CustomEvent<boolean>).detail);
    window.addEventListener(DIRTY_EVENT, on);
    return () => window.removeEventListener(DIRTY_EVENT, on);
  }, []);
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      {dirty ? (
        <>
          <button type="button" className="btn" disabled>Finalize and lock payslips</button>
          <span className="text-sm text-amber-800">Save your changes in step 1 first.</span>
        </>
      ) : (
        <SubmitButton pendingText="Finalizing…"
          confirm="Finalize this month? Payslips will be locked and employees will be able to see them. This cannot be undone.">
          Finalize and lock payslips
        </SubmitButton>
      )}
    </form>
  );
}
