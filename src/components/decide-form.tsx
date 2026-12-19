import { SubmitButton } from "@/components/submit-button";

/**
 * Approve or reject with a remark the employee will see. A remark is
 * optional when approving and required when rejecting (the action checks).
 */
export function DecideForm({ approve, reject }: {
  approve: (fd: FormData) => Promise<void>;
  reject: (fd: FormData) => Promise<void>;
}) {
  return (
    <form className="w-52 space-y-1.5">
      <input className="input py-1 text-sm" name="note" maxLength={500} placeholder="Remark (needed to reject)" aria-label="Remark for the employee" />
      <div className="flex justify-end gap-3">
        <SubmitButton className="text-sm font-medium text-brand-700 hover:underline" formAction={approve}>Approve</SubmitButton>
        <SubmitButton className="text-sm text-red-700 hover:underline" formAction={reject}>Reject</SubmitButton>
      </div>
    </form>
  );
}

/** The remark left on a decided request, with who decided it when known. */
export function Remark({ note, by }: { note: string | null; by?: string | null }) {
  if (!note && !by) return <span className="text-slate-400">—</span>;
  return (
    <div className="w-48 whitespace-normal text-sm">
      {note && <div className="text-slate-800">{note}</div>}
      {by && <div className="text-xs text-slate-500">by {by}</div>}
    </div>
  );
}
