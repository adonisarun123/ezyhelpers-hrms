import type { PermissionRequest } from "@/db/schema";
import { cancelPermission, decidePermission } from "@/app/(app)/leave/permission-actions";
import { SubmitButton } from "@/components/submit-button";
import { durationLabel, timeLabel } from "@/lib/permission-calc";

type Row = { p: PermissionRequest; empName?: string; empCode?: string };

const STATUS: Record<string, string> = {
  pending: "bg-amber-50 text-amber-700",
  approved: "bg-brand-50 text-brand-700",
  rejected: "bg-red-50 text-red-700",
  cancelled: "bg-slate-100 text-slate-600",
};

export function PermissionList({ rows, mode }: { rows: Row[]; mode: "admin" | "self" | "team" }) {
  if (!rows.length) return <p className="text-sm text-slate-500">Nothing here.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="table whitespace-nowrap">
        <thead>
          <tr>{mode !== "self" && <th>Employee</th>}<th>Date</th><th>Time</th><th className="text-right">Hours</th><th>Reason</th><th>Status</th><th></th></tr>
        </thead>
        <tbody>
          {rows.map(({ p, empName, empCode }) => (
            <tr key={p.id}>
              {mode !== "self" && <td><div className="font-medium">{empName}</div><div className="text-xs text-slate-500">{empCode}</div></td>}
              <td>{p.date}</td>
              <td>{timeLabel(p.startTime)} to {timeLabel(p.endTime)}</td>
              <td className="text-right">{durationLabel(p.minutes)}</td>
              <td className="max-w-64 truncate">{p.reason ?? ""}</td>
              <td><span className={`badge ${STATUS[p.status]}`}>{p.status[0].toUpperCase() + p.status.slice(1)}</span></td>
              <td className="text-right">
                <div className="flex justify-end gap-2">
                  {mode !== "self" && p.status === "pending" && (
                    <>
                      <form action={decidePermission.bind(null, p.id, true, mode === "team" ? "team" : "leave")}><button className="text-sm font-medium text-brand-700 hover:underline" type="submit">Approve</button></form>
                      <form action={decidePermission.bind(null, p.id, false, mode === "team" ? "team" : "leave")}><button className="text-sm text-red-700 hover:underline" type="submit">Reject</button></form>
                    </>
                  )}
                  {mode !== "team" && (p.status === "pending" || (mode === "admin" && p.status === "approved")) && (
                    <form action={cancelPermission.bind(null, p.id)}><SubmitButton className="text-sm text-slate-600 hover:underline" confirm="Cancel this permission?">Cancel</SubmitButton></form>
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
