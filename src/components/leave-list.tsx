import type { LeaveRequest } from "@/db/schema";
import { cancelLeave, decideLeave } from "@/app/(app)/leave/actions";
import { num1 } from "@/lib/format";
import { SubmitButton } from "@/components/submit-button";
import { DecideForm, Remark } from "@/components/decide-form";

type Row = { r: LeaveRequest; typeName: string; empName?: string; empCode?: string; deciderName?: string | null };

const STATUS: Record<string, string> = {
  pending: "bg-amber-50 text-amber-700",
  approved: "bg-brand-50 text-brand-700",
  rejected: "bg-red-50 text-red-700",
  cancelled: "bg-slate-100 text-slate-600",
};

export function LeaveList({ rows, mode, waitingOn }: { rows: Row[]; mode: "admin" | "self" | "team"; waitingOn?: string }) {
  if (!rows.length) return <p className="text-sm text-slate-500">Nothing here.</p>;
  const showRemark = mode === "self" || rows.some((x) => x.r.status !== "pending");
  return (
    <div className="overflow-x-auto">
      <table className="table whitespace-nowrap">
        <thead>
          <tr>{mode !== "self" && <th>Employee</th>}<th>Type</th><th>Dates</th><th className="text-right">Days</th><th>Reason</th><th>Status</th>{showRemark && <th>Remark</th>}<th></th></tr>
        </thead>
        <tbody>
          {rows.map(({ r, typeName, empName, empCode, deciderName }) => (
            <tr key={r.id}>
              {mode !== "self" && <td><div className="font-medium">{empName}</div><div className="text-xs text-slate-500">{empCode}</div></td>}
              <td>{typeName}</td>
              <td>{r.fromDate}{r.toDate !== r.fromDate ? ` to ${r.toDate}` : ""}{r.halfDay ? ` (half day${r.halfDayPart === "first" ? ", morning" : r.halfDayPart === "second" ? ", afternoon" : ""})` : ""}</td>
              <td className="text-right">{num1(r.days)}</td>
              <td className="max-w-64 truncate">{r.reason ?? ""}</td>
              <td>
                <span className={`badge ${STATUS[r.status]}`}>{r.status[0].toUpperCase() + r.status.slice(1)}</span>
                {mode === "self" && r.status === "pending" && waitingOn && <div className="mt-1 text-xs text-slate-500">Waiting for {waitingOn}</div>}
              </td>
              {showRemark && <td><Remark note={r.decisionNote} by={r.status === "pending" ? null : deciderName} /></td>}
              <td className="text-right">
                <div className="flex justify-end gap-2">
                  {mode !== "self" && r.status === "pending" && (
                    <DecideForm approve={decideLeave.bind(null, r.id, true, mode === "team" ? "team" : "leave")}
                      reject={decideLeave.bind(null, r.id, false, mode === "team" ? "team" : "leave")} />
                  )}
                  {mode !== "team" && (r.status === "pending" || (mode === "admin" && r.status === "approved")) && (
                    <form action={cancelLeave.bind(null, r.id)}><SubmitButton className="text-sm text-slate-600 hover:underline" confirm="Cancel this leave?">Cancel</SubmitButton></form>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
