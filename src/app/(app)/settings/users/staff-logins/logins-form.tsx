"use client";
import { useActionState, useState } from "react";
import type { NewLogin } from "@/lib/staff-logins";
import { createStaffLogins, type CreatedLogin, type LoginsResult } from "./actions";

const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

function message(c: CreatedLogin, site: string) {
  return `Hi ${c.name}, your EzyHelpers HRMS login is ready.\nSite: ${site}\nEmail: ${c.email}\nTemporary password: ${c.password}\nYou will be asked to set your own password when you first sign in.`;
}

function Results({ created }: { created: CreatedLogin[] }) {
  const site = typeof window === "undefined" ? "" : `${window.location.origin}/login`;
  const [copied, setCopied] = useState<string | null>(null);
  const download = () => {
    const rows = [["Name", "Employee code", "Email", "Temporary password", "Sign-in page"], ...created.map((c) => [c.name, c.empCode, c.email, c.password, site])];
    const blob = new Blob([rows.map((r) => r.map(csvCell).join(",")).join("\n")], { type: "text/csv" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "staff-logins.csv" });
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const copy = async (c: CreatedLogin) => {
    await navigator.clipboard.writeText(message(c, site));
    setCopied(c.email);
  };
  return (
    <section className="card space-y-4 p-5">
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
        <span className="font-semibold">These passwords are shown only once.</span> Download the list or copy each message now and send it to the person privately. Each person must set their own password when they first sign in.
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{created.length} login{created.length === 1 ? "" : "s"} created</h2>
        <button type="button" className="btn" onClick={download}>Download list (CSV)</button>
      </div>
      <div className="overflow-x-auto">
        <table className="table whitespace-nowrap">
          <thead><tr><th>Person</th><th>Email</th><th>Temporary password</th><th></th></tr></thead>
          <tbody>
            {created.map((c) => (
              <tr key={c.email}>
                <td><div className="font-medium">{c.name}</div><div className="text-xs text-slate-500">{c.empCode}{c.manager ? " · Manager" : ""}</div></td>
                <td>{c.email}</td>
                <td className="font-mono">{c.password}</td>
                <td className="text-right">
                  <button type="button" className="text-sm font-medium text-brand-700 hover:underline" onClick={() => copy(c)}>
                    {copied === c.email ? "Copied" : "Copy message"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function LoginsForm({ people }: { people: NewLogin[] }) {
  const [state, action, pending] = useActionState<LoginsResult, FormData>(createStaffLogins, null);
  const [ticked, setTicked] = useState(() => new Set(people.map((p) => p.employeeId)));
  const toggle = (id: number) => setTicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  if (state?.created.length) return <Results created={state.created} />;
  return (
    <form action={action} className="card space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Ready for a login ({people.length})</h2>
        {people.length > 0 && (
          <button type="button" className="text-sm text-brand-700 hover:underline"
            onClick={() => setTicked(ticked.size === people.length ? new Set() : new Set(people.map((p) => p.employeeId)))}>
            {ticked.size === people.length ? "Untick all" : "Tick all"}
          </button>
        )}
      </div>
      {state?.error && <p className="text-sm text-red-700">{state.error}</p>}
      {people.length === 0 ? (
        <p className="text-sm text-slate-500">Everyone with an email on their profile already has a login.</p>
      ) : (
        <>
          <ul className="divide-y divide-slate-100">
            {people.map((p) => (
              <li key={p.employeeId}>
                <label className="flex cursor-pointer items-center gap-3 py-2 text-sm">
                  <input type="checkbox" name="employeeId" value={p.employeeId} checked={ticked.has(p.employeeId)} onChange={() => toggle(p.employeeId)} />
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{p.name}</span> <span className="text-slate-500">{p.empCode}</span>
                    <span className="block truncate text-xs text-slate-500">{p.email}</span>
                  </span>
                  <span className={`badge ${p.roles.includes("manager") ? "bg-sky-50 text-sky-700" : "bg-slate-100 text-slate-700"}`}>
                    {p.roles.includes("manager") ? "Staff + Manager" : "Staff"}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <button className="btn" type="submit" disabled={pending || ticked.size === 0}>
            {pending ? "Creating…" : `Create ${ticked.size} login${ticked.size === 1 ? "" : "s"}`}
          </button>
        </>
      )}
    </form>
  );
}
