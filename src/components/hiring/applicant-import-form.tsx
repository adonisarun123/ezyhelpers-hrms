"use client";
import Link from "next/link";
import { useActionState } from "react";
import { importApplicants, type ImportState } from "@/app/(app)/hiring/import/actions";
import { SubmitButton } from "../submit-button";

export function ApplicantImportForm({ jobs, sources }: { jobs: { id: number; title: string }[]; sources: string[] }) {
  const [state, action] = useActionState<ImportState, FormData>(importApplicants, null);
  return (
    <div className="space-y-4">
      <form action={action} className="card grid gap-4 p-5 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="source">Which portal is this list from?</label>
          <select id="source" name="source" className="input">
            <option value="">Not sure</option>{sources.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="jobId">Add them to this job (optional)</label>
          <select id="jobId" name="jobId" className="input">
            <option value="">Just save to the candidate database</option>
            {jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="file">Excel or CSV file</label>
          <input id="file" type="file" name="file" accept=".xlsx,.csv" required
            className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-brand-700" />
        </div>
        <div className="sm:col-span-2"><SubmitButton pendingText="Importing…">Import applicants</SubmitButton></div>
      </form>
      {state?.error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{state.error}</p>}
      {state && !state.error && (
        <div className="card space-y-3 p-5 text-sm">
          <p className="font-medium text-emerald-800">{state.added} new candidate{state.added === 1 ? "" : "s"} added.</p>
          {!!state.existing?.length && (
            <div>
              <p className="font-medium text-amber-800">{state.existing.length} already in the system (same phone or email), not duplicated:</p>
              <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                {state.existing.map((e) => <li key={e.line}><Link href={`/hiring/candidates/${e.id}`} className="text-brand-700 hover:underline">{e.name}</Link></li>)}
              </ul>
            </div>
          )}
          {!!state.problems?.length && (
            <div>
              <p className="font-medium text-red-800">{state.problems.length} row{state.problems.length === 1 ? "" : "s"} skipped:</p>
              <ul className="mt-1 space-y-0.5 text-slate-600">
                {state.problems.slice(0, 50).map((p) => <li key={p.line}>Row {p.line}: {p.name || "(no name)"}, {p.error}</li>)}
              </ul>
            </div>
          )}
          <Link href="/hiring/candidates" className="btn-secondary">See candidates</Link>
        </div>
      )}
    </div>
  );
}
