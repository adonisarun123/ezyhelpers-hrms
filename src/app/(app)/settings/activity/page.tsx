import Link from "next/link";
import { and, desc, eq, gte, ilike, lt, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/auth";
import { isIsoDate } from "@/lib/dates";
import { SettingsNav } from "../nav";

const PAGE = 50;
const ENTITIES: [string, string][] = [
  ["", "Everything"], ["employee", "Employees"], ["payroll", "Payroll"], ["attendance", "Attendance"],
  ["leave", "Leave"], ["tax_declaration", "Tax declarations"], ["statutory_rates", "Statutory rates"],
  ["tax_year", "Income-tax slabs"], ["holiday", "Holidays"], ["leave_type", "Leave types"],
  ["user", "Logins"], ["session", "Sign-ins"],
  ["hiring", "Hiring: candidates"], ["hiring_job", "Hiring: jobs"], ["hiring_task", "Hiring: tasks"], ["hiring_setup", "Hiring: setup"],
];
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const fmt = (v: unknown) => (v === null || v === undefined || v === "" ? "empty" : typeof v === "object" ? JSON.stringify(v) : String(v));

function Details({ d }: { d: Record<string, unknown> }) {
  const entries = Object.entries(d);
  const isDiff = entries.every(([, v]) => v && typeof v === "object" && "from" in (v as object) && "to" in (v as object));
  return (
    <details className="mt-1 text-xs text-slate-600">
      <summary className="cursor-pointer text-brand-700">Details</summary>
      <ul className="mt-1 space-y-0.5">
        {entries.map(([k, v]) => (
          <li key={k}>
            <span className="font-medium">{k}</span>:{" "}
            {isDiff ? <>{fmt((v as { from: unknown }).from)} → {fmt((v as { to: unknown }).to)}</> : fmt(v)}
          </li>
        ))}
      </ul>
    </details>
  );
}

export default async function Activity({ searchParams }: PageProps<"/settings/activity">) {
  await requirePermission("settings");
  const sp = await searchParams;
  const entity = one(sp.entity), q = one(sp.q).trim(), from = one(sp.from), to = one(sp.to);
  const page = Math.max(1, Number(one(sp.page)) || 1);

  const where: SQL[] = [];
  if (entity) where.push(eq(schema.auditLog.entity, entity));
  if (q) where.push(or(ilike(schema.auditLog.summary, `%${q}%`), ilike(schema.auditLog.actor, `%${q}%`), ilike(schema.auditLog.entityId, `%${q}%`))!);
  // Dates are IST calendar days.
  if (isIsoDate(from)) where.push(gte(schema.auditLog.at, sql`${from}::date::timestamp AT TIME ZONE 'Asia/Kolkata'`));
  if (isIsoDate(to)) where.push(lt(schema.auditLog.at, sql`(${to}::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata'`));
  const rows = await db.select().from(schema.auditLog).where(where.length ? and(...where) : undefined)
    .orderBy(desc(schema.auditLog.at), desc(schema.auditLog.id)).limit(PAGE + 1).offset((page - 1) * PAGE);
  const more = rows.length > PAGE;
  const link = (p: number) => `/settings/activity?${new URLSearchParams({ entity, q, from, to, page: String(p) })}`;

  return (
    <div className="space-y-4">
      <SettingsNav active="/settings/activity" />
      <p className="text-sm text-slate-500">Every change made in the app, who made it and when. Entries cannot be edited or deleted here.</p>
      <form className="card flex flex-wrap items-end gap-3 p-4">
        <div className="grow">
          <label className="label" htmlFor="q">Search</label>
          <input className="input" id="q" name="q" defaultValue={q} placeholder="Name, code, email…" />
        </div>
        <div>
          <label className="label" htmlFor="entity">Area</label>
          <select className="input" id="entity" name="entity" defaultValue={entity}>
            {ENTITIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <div><label className="label" htmlFor="from">From</label><input className="input" id="from" name="from" type="date" defaultValue={from} /></div>
        <div><label className="label" htmlFor="to">To</label><input className="input" id="to" name="to" type="date" defaultValue={to} /></div>
        <button className="btn-secondary">Show</button>
      </form>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>When</th><th>Who</th><th>What</th></tr></thead>
          <tbody>
            {rows.slice(0, PAGE).map((r) => (
              <tr key={r.id} className="align-top">
                <td className="whitespace-nowrap text-sm text-slate-600">
                  {r.at.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                </td>
                <td className="text-sm">{r.actor}</td>
                <td className="text-sm">
                  <span className={r.action === "sign_in_failed" ? "text-red-700" : ""}>{r.summary}</span>
                  {r.details && Object.keys(r.details).length > 0 && <Details d={r.details} />}
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={3} className="py-8 text-center text-slate-500">Nothing recorded for these filters.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex justify-between text-sm">
        {page > 1 ? <Link className="text-brand-700 hover:underline" href={link(page - 1)}>← Newer</Link> : <span />}
        {more && <Link className="text-brand-700 hover:underline" href={link(page + 1)}>Older →</Link>}
      </div>
    </div>
  );
}
