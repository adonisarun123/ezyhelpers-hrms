"use client";
import { useActionState } from "react";
import { confirmImport, previewImport, type PreviewState } from "@/app/(app)/employees/import/actions";
import { SubmitButton } from "./submit-button";

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

export function ImportForm() {
  const [state, upload, pending] = useActionState<PreviewState, FormData>(previewImport, null);
  const rows = state?.rows ?? [];
  const ready = rows.filter((r) => r.data && !r.exists);
  const problems = rows.filter((r) => r.error);
  const existing = rows.filter((r) => r.exists);

  return (
    <>
      <form action={upload} className="card space-y-3 p-5">
        <h2 className="font-semibold">2. Upload the filled sheet</h2>
        <input type="file" name="file" accept=".xlsx,.csv" required
          className="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:font-medium file:text-brand-700 hover:file:bg-brand-100" />
        <button className="btn" disabled={pending}>{pending ? "Reading file…" : "Check file"}</button>
        {state?.error && <p className="text-sm text-red-700">{state.error}</p>}
      </form>

      {rows.length > 0 && (
        <section className="card">
          <div className="space-y-1 border-b border-slate-100 p-5">
            <h2 className="font-semibold">3. Check and confirm</h2>
            <p className="text-sm text-slate-600">
              From <strong>{state?.fileName}</strong>: <strong className="text-brand-700">{ready.length} ready to add</strong>
              {problems.length > 0 && <>, <strong className="text-red-700">{problems.length} need fixing</strong></>}
              {existing.length > 0 && <>, {existing.length} already added (will be skipped)</>}.
            </p>
            {problems.length > 0 && (
              <p className="text-sm text-slate-500">Fix the rows marked in red in your sheet and upload it again, or add the ready ones now and the rest later.</p>
            )}
            {state?.unknownHeaders?.length ? (
              <p className="text-sm text-amber-800">Columns ignored: {state.unknownHeaders.join(", ")}</p>
            ) : null}
          </div>
          <div className="overflow-x-auto">
            <table className="table whitespace-nowrap">
              <thead><tr><th>Line</th><th>Code</th><th>Name</th><th>Category</th><th>Payroll</th><th className="text-right">Monthly gross</th><th>Status</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.line} className={r.error ? "bg-red-50/60" : ""}>
                    <td className="text-slate-500">{r.line}</td>
                    <td>{r.code}</td>
                    <td className="font-medium">{r.name}</td>
                    <td>{r.data ? (r.data.category === "field_helper" ? "Field helper" : "Office staff") : ""}</td>
                    <td>{r.data ? (r.data.payrollStatus === "on_payroll" ? "On payroll" : "Not on payroll") : ""}</td>
                    <td className="text-right">{r.data ? rupees(r.data.basic + r.data.hra + r.data.special) : ""}</td>
                    <td className="whitespace-normal text-sm">
                      {r.error ? <span className="text-red-700">{r.error}</span>
                        : r.exists ? <span className="text-slate-500">Already added</span>
                        : <span className="text-brand-700">Ready</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {ready.length > 0 && (
            <form action={confirmImport} className="border-t border-slate-100 p-5">
              <input type="hidden" name="payload" value={JSON.stringify(ready)} />
              <SubmitButton pendingText="Adding…">Add {ready.length} employee{ready.length === 1 ? "" : "s"}</SubmitButton>
            </form>
          )}
        </section>
      )}
    </>
  );
}
