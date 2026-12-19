"use client";
import { useMemo, useState } from "react";
import { ROLES, ROLE_INFO, type Role } from "@/lib/permissions";
import { SubmitButton } from "./submit-button";

type Emp = { id: number; name: string; empCode: string; department: string | null; takenBy?: string | null };

/** A random, readable first password (no look-alike characters). */
function makePassword() {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const buf = new Uint32Array(12);
  crypto.getRandomValues(buf);
  return Array.from(buf, (n) => chars[n % chars.length]).join("");
}

export function PasswordField({ name = "password", label }: { name?: string; label: string }) {
  const [value, setValue] = useState("");
  const [show, setShow] = useState(false);
  return (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <div className="flex gap-2">
        <input className="input font-mono" id={name} name={name} type={show ? "text" : "password"} minLength={8} required
          autoComplete="new-password" value={value} onChange={(e) => setValue(e.target.value)} placeholder="8+ characters" />
        <button type="button" className="btn-secondary shrink-0" onClick={() => { setValue(makePassword()); setShow(true); }}>Generate</button>
      </div>
      <p className="mt-1 text-xs text-slate-500">Share it with the person privately. They must set their own password when they first sign in.</p>
    </div>
  );
}

export function UserForm({
  action, employees, initial, isNew, submitLabel, canGrantAdmin = true,
}: {
  canGrantAdmin?: boolean;
  action: (fd: FormData) => Promise<void>;
  employees: Emp[];
  initial?: { name: string | null; email: string; roles: Role[]; employeeId: number | null; team: number[] };
  isNew: boolean;
  submitLabel: string;
}) {
  const [roles, setRoles] = useState<Role[]>(initial?.roles ?? ["staff"]);
  const [employeeId, setEmployeeId] = useState<string>(initial?.employeeId ? String(initial.employeeId) : "");
  const [team, setTeam] = useState<Set<number>>(new Set(initial?.team ?? []));
  const [filter, setFilter] = useState("");
  const [name, setName] = useState(initial?.name ?? "");
  const [email, setEmail] = useState(initial?.email ?? "");

  const toggle = (r: Role) => setRoles((cur) => (cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r]));
  const isManager = roles.includes("manager");
  const needsEmployee = roles.includes("staff");
  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return employees.filter((e) => String(e.id) !== employeeId
      && (!q || `${e.name} ${e.empCode} ${e.department ?? ""}`.toLowerCase().includes(q)));
  }, [employees, filter, employeeId]);

  function pickEmployee(v: string) {
    setEmployeeId(v);
    const e = employees.find((x) => String(x.id) === v);
    if (e && !name) setName(e.name);
  }

  return (
    <form action={action} className="space-y-6">
      <section className="card grid gap-4 p-5 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="name">Full name</label>
          <input className="input" id="name" name="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Priya Sharma" />
        </div>
        <div>
          <label className="label" htmlFor="email">Login email<span className="text-red-600"> *</span></label>
          <input className="input" id="email" name="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@ezyhelpers.com" />
        </div>
        {isNew && <div className="sm:col-span-2 sm:max-w-md"><PasswordField label="First password *" /></div>}
      </section>

      <section className="card space-y-3 p-5">
        <div>
          <h2 className="font-semibold">Roles</h2>
          <p className="text-sm text-slate-500">Tick one or more. A person gets everything any of their roles allows.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {ROLES.map((r) => {
            const on = roles.includes(r);
            const locked = r === "admin" && !canGrantAdmin;
            return (
              <label key={r} className={`flex gap-3 rounded-xl border p-4 transition ${locked ? "cursor-not-allowed opacity-50" : "cursor-pointer"} ${on ? "border-brand-600 bg-brand-50 ring-1 ring-brand-600" : "border-slate-200 hover:border-slate-300"}`}>
                <input type="checkbox" name="roles" value={r} checked={on} disabled={locked} onChange={() => toggle(r)} className="mt-1 h-4 w-4 accent-brand-600" />
                <span>
                  <span className="block font-medium text-slate-900">{ROLE_INFO[r].label}</span>
                  <span className="block text-sm text-slate-600">{ROLE_INFO[r].summary}</span>
                  {locked && <span className="mt-1 block text-xs text-slate-500">Only an Admin can give this role.</span>}
                </span>
              </label>
            );
          })}
        </div>
        {roles.length === 0 && <p className="text-sm text-amber-700">Pick at least one role.</p>}
      </section>

      <section className="card space-y-3 p-5">
        <div>
          <h2 className="font-semibold">Linked employee{needsEmployee && <span className="text-red-600"> *</span>}</h2>
          <p className="text-sm text-slate-500">
            {needsEmployee ? "Staff see the payslips, leave and tax of this employee." : "Optional. Link it if this person is also on the employee list."}
          </p>
        </div>
        <select className="input sm:max-w-md" name="employeeId" value={employeeId} onChange={(e) => pickEmployee(e.target.value)} required={needsEmployee}>
          <option value="">Not linked</option>
          {employees.map((e) => (
            <option key={e.id} value={e.id} disabled={!!e.takenBy}>
              {e.name} ({e.empCode}){e.takenBy ? `, already linked to ${e.takenBy}` : ""}
            </option>
          ))}
        </select>
      </section>

      {isManager && (
        <section className="card space-y-3 p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-semibold">Team ({team.size})</h2>
              <p className="text-sm text-slate-500">This manager approves leave and sees attendance for the people ticked here.</p>
            </div>
            <input className="input sm:max-w-xs" placeholder="Search name, code or department" value={filter} onChange={(e) => setFilter(e.target.value)} />
          </div>
          {[...team].map((id) => <input key={id} type="hidden" name="team" value={id} />)}
          <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
            {shown.length === 0 && <p className="p-3 text-sm text-slate-500">No employees match.</p>}
            {shown.map((e) => (
              <label key={e.id} className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-slate-50">
                <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={team.has(e.id)}
                  onChange={() => setTeam((cur) => { const n = new Set(cur); if (n.has(e.id)) n.delete(e.id); else n.add(e.id); return n; })} />
                <span className="flex-1 font-medium">{e.name}</span>
                <span className="text-slate-500">{e.empCode}{e.department ? ` · ${e.department}` : ""}</span>
              </label>
            ))}
          </div>
        </section>
      )}

      <SubmitButton pendingText="Saving…">{submitLabel}</SubmitButton>
    </form>
  );
}
