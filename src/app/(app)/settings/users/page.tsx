import Link from "next/link";
import { asc, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { PlusIcon } from "@/components/icons";
import { requirePermission } from "@/lib/auth";
import { ROLES, ROLE_INFO, cleanRoles, type Role } from "@/lib/permissions";
import { SettingsNav } from "../nav";

const CHIP: Record<Role, string> = {
  admin: "bg-violet-50 text-violet-700",
  hr: "bg-brand-50 text-brand-700",
  manager: "bg-sky-50 text-sky-700",
  staff: "bg-slate-100 text-slate-700",
};

const when = (d: Date | null) => d
  ? d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
  : "Never";

export default async function Users({ searchParams }: PageProps<"/settings/users">) {
  await requirePermission("users");
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const roleFilter = ROLES.find((r) => r === one(sp.role));
  const showInactive = one(sp.show) === "all";

  const rows = await db.select({
    u: schema.users,
    empName: schema.employees.name,
    empCode: schema.employees.empCode,
    teamSize: sql<number>`(select count(*)::int from ${schema.managerTeam} where ${schema.managerTeam.userId} = ${schema.users.id})`,
  }).from(schema.users)
    .leftJoin(schema.employees, sql`${schema.employees.id} = ${schema.users.employeeId}`)
    .orderBy(asc(schema.users.email));

  const counts = Object.fromEntries(ROLES.map((r) => [r, rows.filter((x) => x.u.active && cleanRoles(x.u.roles).includes(r)).length])) as Record<Role, number>;
  const list = rows.filter((x) => (showInactive || x.u.active) && (!roleFilter || cleanRoles(x.u.roles).includes(roleFilter)));
  const inactive = rows.filter((x) => !x.u.active).length;
  const href = (q: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][]);
    return `/settings/users${p.size ? `?${p}` : ""}`;
  };

  return (
    <div className="space-y-6">
      <SettingsNav active="/settings/users" />
      <Flash error={sp.error} ok={sp.ok} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2 text-sm">
          <Link href={href({ show: showInactive ? "all" : undefined })}
            className={`rounded-full border px-3 py-1 ${!roleFilter ? "border-brand-600 bg-brand-50 text-brand-700" : "border-slate-200 text-slate-600 hover:border-slate-300"}`}>
            Everyone ({rows.filter((x) => x.u.active).length})
          </Link>
          {ROLES.map((r) => (
            <Link key={r} href={href({ role: r, show: showInactive ? "all" : undefined })}
              className={`rounded-full border px-3 py-1 ${roleFilter === r ? "border-brand-600 bg-brand-50 text-brand-700" : "border-slate-200 text-slate-600 hover:border-slate-300"}`}>
              {ROLE_INFO[r].label} ({counts[r]})
            </Link>
          ))}
        </div>
        <div className="flex gap-2">
          <Link className="btn-secondary" href="/settings/users/staff-logins">Staff logins</Link>
          <Link className="btn" href="/settings/users/new"><PlusIcon className="h-4 w-4" /> Add user</Link>
        </div>
      </div>

      <div className="card overflow-x-auto">
        <table className="table whitespace-nowrap">
          <thead><tr><th>Person</th><th>Roles</th><th>Linked employee</th><th>Last sign-in</th><th></th></tr></thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-slate-500">No users here yet.</td></tr>}
            {list.map(({ u, empName, empCode, teamSize }) => {
              const roles = cleanRoles(u.roles);
              return (
                <tr key={u.id} className={u.active ? "" : "opacity-60"}>
                  <td>
                    <div className="font-medium">{u.name ?? empName ?? u.email}</div>
                    <div className="text-xs text-slate-500">{u.email}</div>
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      {roles.map((r) => <span key={r} className={`badge ${CHIP[r]}`}>{ROLE_INFO[r].label}{r === "manager" ? ` · ${teamSize}` : ""}</span>)}
                      {!u.active && <span className="badge bg-red-50 text-red-700">Deactivated</span>}
                    </div>
                  </td>
                  <td>{empName ? <><span>{empName}</span> <span className="text-xs text-slate-500">{empCode}</span></> : <span className="text-slate-400">—</span>}</td>
                  <td className="text-slate-600">{when(u.lastLoginAt)}</td>
                  <td className="text-right"><Link className="text-sm font-medium text-brand-700 hover:underline" href={`/settings/users/${u.id}`}>Edit</Link></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {inactive > 0 && (
        <p className="text-sm text-slate-500">
          <Link className="text-brand-700 hover:underline" href={href({ role: roleFilter, show: showInactive ? undefined : "all" })}>
            {showInactive ? "Hide" : "Show"} {inactive} deactivated user{inactive === 1 ? "" : "s"}
          </Link>
        </p>
      )}

      <details className="card p-5 text-sm">
        <summary className="cursor-pointer font-medium">What each role can do</summary>
        <ul className="mt-3 space-y-2">
          {ROLES.map((r) => <li key={r}><span className="font-medium">{ROLE_INFO[r].label}:</span> <span className="text-slate-600">{ROLE_INFO[r].summary}</span></li>)}
        </ul>
      </details>
    </div>
  );
}
