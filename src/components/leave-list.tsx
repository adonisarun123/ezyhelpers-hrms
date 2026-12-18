import type { LeaveRequest } from "@/db/schema";
import { cancelLeave, decideLeave } from "@/app/(app)/leave/actions";
import { num1 } from "@/lib/format";
import { SubmitButton } from "@/components/submit-button";

type Row = { r: LeaveRequest; typeName: string; empName?: string; empCode?: string };

const STATUS: Record<string, string> = {
  pending: "bg-amber-50 text-amber-700",
  approved: "bg-brand-50 text-brand-700",
  rejected: "bg-red-50 text-red-700",
  cancelled: "bg-slate-100 text-slate-600",
};

export function LeaveList({ rows, mode }: { rows: Row[]; mode: "admin" | "self" | "team" }) {
  if (!rows.length) return <p className="text-sm text-slate-500">Nothing here.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="table whitespace-nowrap">
        <thead>
          <tr>{mode !== "self" && <th>Employee</th>}<th>Type</th><th>Dates</th><th className="text-right">Days</th><th>Reason</th><th>Status</th><th></th></tr>
        </thead>
        <tbody>
          {rows.map(({ r, typeName, empName, empCode }) => (
            <tr key={r.id}>
              {mode !== "self" && <td><div className="font-medium">{empName}</div><div className="text-xs text-slate-500">{empCode}</div></td>}
              <td>{typeName}</td>
              <td>{r.fromDate}{r.toDate !== r.fromDate ? ` to ${r.toDate}` : ""}{r.halfDay ? ` (half day${r.halfDayPart === "first" ? ", morning" : r.halfDayPart === "second" ? ", afternoon" : ""})` : ""}</td>
              <td className="text-right">{num1(r.days)}</td>
              <td className="max-w-64 truncate">{r.reason ?? ""}</td>
              <td><span className={`badge ${STATUS[r.status]}`}>{r.status[0].toUpperCase() + r.status.slice(1)}</span></td>
              <td className="text-right">
                <div className="flex justify-end gap-2">
                  {mode !== "self" && r.status === "pending" && (
                    <>
                      <form action={decideLeave.bind(null, r.id, true, mode === "team" ? "team" : "leave")}><button className="text-sm font-medium text-brand-700 hover:underline" type="submit">Approve</button></form>
                      <form action={decideLeave.bind(null, r.id, false, mode === "team" ? "team" : "leave")}><button className="text-sm text-red-700 hover:underline" type="submit">Reject</button></form>
                    </>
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
