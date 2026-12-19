import { cleanRoles, roleLabels } from "@/lib/permissions";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Employee } from "@/db/schema";
import { Flash } from "@/components/flash";
import { BankFields, JobFields, PersonalFields, SalarySection, WorkFields } from "@/components/employee-form";
import { AttendanceRibbon, MonthNumbers } from "@/components/attendance-ribbon";
import { personHistory, personMonth } from "@/lib/attendance";
import { managerChoices, officeChoices } from "@/lib/people";
import { monthlyGross } from "@/lib/payroll/engine";
import { todayIst } from "@/lib/dates";
import { EMPLOYMENT_TYPES, EXIT_REASONS, WORK_MODES, type ExitReason } from "@/lib/employee-schema";
import { SubmitButton } from "@/components/submit-button";
import { AlertIcon, ChevronLeft } from "@/components/icons";
import { requirePermission } from "@/lib/auth";
import { getStatutorySettings } from "@/lib/settings";
import { missingDetails, type MissingItem } from "@/lib/profile";
import type { Section } from "@/lib/employee-schema";
import { categoryLabel, periodLabel, rupees } from "@/lib/format";
import { addPagesToDocument, deleteEmployeeDocument, setFinalPayHold, setPortalAccess, undoExit, updateEmployeeSection, uploadEmployeeDocument } from "../actions";
import { DOC_KINDS, canCombine, type DocKind } from "@/lib/employee-docs";
import { DocFilesForm } from "@/components/doc-files-form";

const TABS = [
  ["overview", "Overview"], ["work", "Work status"], ["salary", "Salary"], ["bank", "Bank and IDs"], ["personal", "Personal"],
  ["job", "Job"], ["documents", "Documents"], ["payslips", "Payslips"], ["login", "Login"],
] as const;
type Tab = (typeof TABS)[number][0];

const fmtDate = (d: string | null) =>
  d ? new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : null;
const mask = (v: string | null) => (v && v.length > 4 ? `•••• ${v.slice(-4)}` : v);

function Row({ label, value, missing }: { label: string; value: React.ReactNode; missing?: boolean }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className={`text-right ${missing ? "font-medium text-amber-700" : "text-slate-900"}`}>
        {value || (missing ? "Missing" : <span className="text-slate-400">Not set</span>)}
      </dd>
    </div>
  );
}

function SummaryCard({ id, title, tab, items, missing }: {
  id: number; title: string; tab: Section; items: [string, React.ReactNode, string?][]; missing: MissingItem[];
}) {
  const gaps = new Set(missing.filter((m) => m.section === tab).map((m) => m.label));
  return (
    <section className="card p-5">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-semibold">{title}</h2>
        <Link href={`/employees/${id}?tab=${tab}`} className="text-sm font-medium text-brand-700 hover:underline">
          {gaps.size ? `Add ${gaps.size} missing` : "Edit"}
        </Link>
      </div>
      <dl className="divide-y divide-slate-100">
        {items.map(([label, value, key]) => <Row key={label} label={label} value={value} missing={gaps.has(key ?? label)} />)}
      </dl>
    </section>
  );
}

function SectionForm({ e, section, children, note }: { e: Employee; section: Section; children: React.ReactNode; note?: string }) {
  return (
    <form action={updateEmployeeSection.bind(null, e.id, section)} className="card space-y-5 p-5">
      {note && <p className="text-sm text-slate-500">{note}</p>}
      {children}
      <div className="flex gap-3 border-t border-slate-100 pt-4">
        <SubmitButton pendingText="Saving…">Save</SubmitButton>
        <Link href={`/employees/${e.id}`} className="btn-secondary">Cancel</Link>
      </div>
    </form>
  );
}

export default async function EmployeeProfile({ params, searchParams }: PageProps<"/employees/[id]">) {
  await requirePermission("employees");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const tab: Tab = (TABS.find(([k]) => k === one(sp.tab))?.[0]) ?? "overview";
  const error = one(sp.error), ok = one(sp.ok);

  const e = await db.query.employees.findFirst({ where: eq(schema.employees.id, id) });
  if (!e) notFound();
  const [login, settings] = await Promise.all([
    db.query.users.findFirst({ where: eq(schema.users.employeeId, id) }),
    getStatutorySettings(),
  ]);
  const missing = missingDetails(e, settings.esiWageLimit ?? undefined);
  const gross = monthlyGross(e);
  const today = todayIst();
  const [office, manager, reports, offices, managers] = await Promise.all([
    e.officeId ? db.query.offices.findFirst({ where: eq(schema.offices.id, e.officeId) }) : null,
    e.reportingManagerId ? db.query.employees.findFirst({ where: eq(schema.employees.id, e.reportingManagerId) }) : null,
    db.select({ id: schema.employees.id, name: schema.employees.name }).from(schema.employees)
      .where(and(eq(schema.employees.reportingManagerId, id), eq(schema.employees.status, "active"))),
    tab === "work" ? officeChoices() : [],
    tab === "work" ? managerChoices() : [],
  ]);
  // Month shown on the attendance strip: ?m=YYYY-MM, default this month.
  const mParam = one(sp.m);
  const [vy, vm] = mParam && /^\d{4}-\d{2}$/.test(mParam) ? mParam.split("-").map(Number) : today.split("-").map(Number);
  const shiftMonth = (n: number) => { const d = new Date(Date.UTC(vy, vm - 1 + n, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; };
  const viewKey = `${vy}-${String(vm).padStart(2, "0")}`;
  const overview = tab === "overview";
  const month = overview ? await personMonth(e, vy, vm, today) : null;
  const history = overview ? await personHistory(e, today, 6) : [];
  const pay = overview && history.length ? new Map((await db
    .select({ net: schema.payslips.net, year: schema.payrollRuns.year, month: schema.payrollRuns.month })
    .from(schema.payslips).innerJoin(schema.payrollRuns, eq(schema.payslips.runId, schema.payrollRuns.id))
    .where(eq(schema.payslips.employeeId, id))).map((p) => [`${p.year}-${p.month}`, p.net])) : new Map<string, number>();
  const typeLabel = EMPLOYMENT_TYPES[e.employmentType as keyof typeof EMPLOYMENT_TYPES] ?? e.employmentType;
  const modeLabel = WORK_MODES[e.workMode as keyof typeof WORK_MODES] ?? e.workMode;
  const probationDue = e.employmentType === "probation" && e.probationEndDate && e.probationEndDate <= today;
  const onPayroll = e.payrollStatus === "on_payroll";
  const initials = e.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

  const slips = tab === "payslips" ? await db
    .select({ id: schema.payslips.id, net: schema.payslips.net, gross: schema.payslips.gross, year: schema.payrollRuns.year, month: schema.payrollRuns.month, status: schema.payrollRuns.status })
    .from(schema.payslips)
    .innerJoin(schema.payrollRuns, eq(schema.payslips.runId, schema.payrollRuns.id))
    .where(eq(schema.payslips.employeeId, id))
    .orderBy(desc(schema.payrollRuns.year), desc(schema.payrollRuns.month)) : [];

  const docs = tab === "documents" ? await db
    .select({ id: schema.employeeDocuments.id, kind: schema.employeeDocuments.kind, fileName: schema.employeeDocuments.fileName,
      size: schema.employeeDocuments.size, mimeType: schema.employeeDocuments.mimeType, note: schema.employeeDocuments.note, uploadedBy: schema.employeeDocuments.uploadedBy,
      createdAt: schema.employeeDocuments.createdAt })
    .from(schema.employeeDocuments).where(eq(schema.employeeDocuments.employeeId, id))
    .orderBy(desc(schema.employeeDocuments.createdAt)) : [];
  const settlement = e.status === "exited"
    ? await db.query.finalSettlements.findFirst({ where: eq(schema.finalSettlements.employeeId, id), columns: { status: true } })
    : null;

  return (
    <div className="space-y-6">
      <Link href="/employees" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand-700">
        <ChevronLeft className="h-4 w-4" /> Employees
      </Link>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-start gap-5 p-5">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-brand-100 text-lg font-semibold text-brand-800">{initials}</span>
          <div className="min-w-0 grow">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{e.name}</h1>
            <p className="text-sm text-slate-500">
              {[e.designation, e.department, e.empCode].filter(Boolean).join(", ")}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {e.status === "exited"
                ? <span className="badge bg-slate-800 text-white">Has left</span>
                : <span className={`badge ${e.employmentType === "probation" ? "bg-amber-50 text-amber-800" : e.employmentType === "intern" ? "bg-violet-50 text-violet-800" : "bg-emerald-50 text-emerald-800"}`}>
                    {typeLabel}{e.employmentType === "probation" && e.probationEndDate ? ` until ${fmtDate(e.probationEndDate)}` : ""}
                  </span>}
              <span className="badge bg-brand-50 text-brand-800">{modeLabel}</span>
              {office && <span className="badge bg-slate-100 text-slate-700">{office.name}{office.city && !office.name.includes(office.city) ? `, ${office.city}` : ""}</span>}
              <span className={`badge ${onPayroll ? "bg-slate-100 text-slate-700" : "bg-slate-100 text-slate-500"}`}>{onPayroll ? "On payroll" : "Not on payroll"}</span>
              {missing.length > 0 && e.status === "active" && <span className="badge bg-amber-50 text-amber-800"><AlertIcon className="mr-1 h-3.5 w-3.5" />{missing.length} detail{missing.length === 1 ? "" : "s"} missing</span>}
            </div>
          </div>
          <div className="flex flex-col items-end gap-3">
            {onPayroll && (
              <div className="text-right">
                <div className="text-xs text-slate-500">Monthly gross</div>
                <div className="text-xl font-semibold tabular-nums">{gross ? rupees(gross) : <span className="text-amber-700">Not set</span>}</div>
              </div>
            )}
            {e.status === "active" && <Link href={`/employees/${id}/exit`} className="btn-danger px-3! py-1.5!">Mark as left</Link>}
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-px border-t border-slate-100 bg-slate-100 text-sm sm:grid-cols-4">
          {([
            ["Reports to", manager ? <Link key="m" href={`/employees/${manager.id}`} className="text-brand-700 hover:underline">{manager.name}</Link> : null],
            ["Joined", fmtDate(e.dateOfJoining)],
            ["Team", reports.length ? (reports.length === 1 ? `${reports[0].name} reports to them` : `${reports.length} people report to them`) : null],
            ["Category", categoryLabel(e.category)],
          ] as [string, React.ReactNode][]).map(([k, v]) => (
            <div key={k} className="bg-white px-5 py-3">
              <dt className="text-xs text-slate-500">{k}</dt>
              <dd className="mt-0.5 truncate font-medium text-slate-900">{v || <Link href={`/employees/${id}?tab=work`} className="font-normal text-slate-400 hover:text-brand-700">Not set</Link>}</dd>
            </div>
          ))}
        </dl>
      </section>

      {e.status === "exited" && (
        <section className="rounded-xl border border-slate-300 bg-slate-50 p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="font-semibold text-slate-900">
                Left on {fmtDate(e.dateOfExit) ?? "an unknown date"}{e.exitReason ? `: ${EXIT_REASONS[e.exitReason as ExitReason] ?? e.exitReason}` : ""}
              </h2>
              {e.exitNote && <p className="mt-1 max-w-prose text-sm text-slate-700">{e.exitNote}</p>}
              {e.exitRecordedBy && <p className="mt-1 text-xs text-slate-500">Recorded by {e.exitRecordedBy}{e.exitRecordedAt ? ` on ${e.exitRecordedAt.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}` : ""}</p>}
              {e.holdFinalPay && <p className="mt-2 text-sm font-medium text-red-700">Final salary is on hold and is left out of payroll.</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href={`/employees/${id}/settlement`} className="btn">
                {settlement?.status === "final" ? "View final settlement" : settlement ? "Continue final settlement" : "Work out final settlement"}
              </Link>
              <form action={setFinalPayHold.bind(null, id, !e.holdFinalPay)}>
                <SubmitButton className="btn-secondary" pendingText="Saving…">{e.holdFinalPay ? "Release final pay" : "Hold final pay"}</SubmitButton>
              </form>
              <form action={undoExit.bind(null, id)}>
                <SubmitButton className="btn-secondary" pendingText="Saving…">Move back to working here</SubmitButton>
              </form>
            </div>
          </div>
        </section>
      )}

      {probationDue && e.status === "active" && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-900">
          Probation ended on {fmtDate(e.probationEndDate)}. <Link className="font-medium underline" href={`/employees/${id}?tab=work`}>Confirm them as permanent or extend it</Link>.
        </div>
      )}

      <nav className="-mb-2 flex gap-1 overflow-x-auto border-b border-slate-200" aria-label="Profile sections">
        {TABS.map(([k, label]) => {
          const n = missing.filter((m) => m.section === k).length;
          return (
            <Link key={k} href={k === "overview" ? `/employees/${id}` : `/employees/${id}?tab=${k}`}
              className={`-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${
                tab === k ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
              {label}
              {n > 0 && <span className="rounded-full bg-amber-100 px-1.5 text-xs text-amber-800">{n}</span>}
            </Link>
          );
        })}
      </nav>
      <Flash error={error} ok={ok} />

      {tab === "overview" && (
        <>
          {month && (
            <section className="card p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-semibold">Attendance, {periodLabel(vy, vm)}</h2>
                <div className="flex items-center gap-1 text-sm">
                  <Link className="rounded-md px-2 py-1 text-slate-600 hover:bg-slate-100" href={`/employees/${id}?m=${shiftMonth(-1)}`} aria-label="Previous month">← {periodLabel(...(shiftMonth(-1).split("-").map(Number) as [number, number])).split(" ")[0]}</Link>
                  {viewKey !== today.slice(0, 7) && <Link className="rounded-md px-2 py-1 text-brand-700 hover:bg-brand-50" href={`/employees/${id}`}>This month</Link>}
                  {viewKey < today.slice(0, 7) && <Link className="rounded-md px-2 py-1 text-slate-600 hover:bg-slate-100" href={`/employees/${id}?m=${shiftMonth(1)}`} aria-label="Next month">{periodLabel(...(shiftMonth(1).split("-").map(Number) as [number, number])).split(" ")[0]} →</Link>}
                </div>
              </div>
              <AttendanceRibbon days={month.days} today={today} />
              <div className="mt-5 border-t border-slate-100 pt-4">
                {month.summary ? <MonthNumbers s={month.summary} /> : <p className="text-sm text-slate-500">This month hasn&apos;t started yet.</p>}
                {viewKey === today.slice(0, 7) && <p className="mt-3 text-xs text-slate-500">Counted up to today. Days nobody marked count as present.</p>}
              </div>
            </section>
          )}

          {history.length > 0 && (
            <section className="card overflow-x-auto">
              <h2 className="px-5 pt-5 pb-3 font-semibold">Monthly summary</h2>
              <table className="table">
                <thead><tr><th>Month</th><th className="text-right">Present</th><th className="text-right">Absent</th><th className="text-right">Leave</th><th className="text-right">Loss of pay</th>{onPayroll && <th className="text-right">Take-home</th>}</tr></thead>
                <tbody>
                  {history.map(({ year, month: m, summary: h }) => (
                    <tr key={`${year}-${m}`}>
                      <td className="whitespace-nowrap"><Link className="text-brand-700 hover:underline" href={`/employees/${id}?m=${year}-${String(m).padStart(2, "0")}`}>{periodLabel(year, m)}</Link></td>
                      <td className="text-right tabular-nums">{h.present + h.halfDays * 0.5}</td>
                      <td className={`text-right tabular-nums ${h.absent ? "font-medium text-red-700" : ""}`}>{h.absent + h.halfDays * 0.5}</td>
                      <td className="text-right tabular-nums">{h.paidLeave + h.unpaidLeave}</td>
                      <td className={`text-right tabular-nums ${h.lop ? "font-medium text-red-700" : ""}`}>{h.lop}</td>
                      {onPayroll && <td className="text-right tabular-nums">{pay.has(`${year}-${m}`) ? rupees(pay.get(`${year}-${m}`)!) : <span className="text-slate-400">No payslip</span>}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {missing.length > 0 && (
            <section className="rounded-xl border border-amber-200 bg-amber-50 p-5">
              <h2 className="font-semibold text-amber-900">Still to fill in</h2>
              <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
                {missing.map((m) => (
                  <li key={m.label}>
                    <Link href={`/employees/${id}?tab=${m.section}`} className="text-amber-900 hover:underline">
                      <strong>{m.label}</strong> <span className="text-amber-800">({m.why})</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            {onPayroll && (
              <SummaryCard id={id} title="Salary" tab="salary" missing={missing} items={[
                ["Monthly gross", gross ? rupees(gross) : null, "Monthly salary"],
                ["Basic salary", gross ? rupees(e.basic) : null], ["HRA", gross ? rupees(e.hra) : null],
                ["Medical allowance", gross ? rupees(e.medical) : null], ["Conveyance allowance", gross ? rupees(e.conveyance) : null],
                ["Special allowance", gross ? rupees(e.special) : null],
                ["Deductions", [e.pfApplicable && "PF", e.esiMode !== "no" && (e.esiMode === "yes" ? "ESI" : "ESI if eligible"), e.ptApplicable && "PT", e.tdsApplicable && "TDS"].filter(Boolean).join(", ")],
              ]} />
            )}
            <SummaryCard id={id} title="Bank and ID numbers" tab="bank" missing={missing} items={[
              ["Bank", e.bankName], ["Account number", mask(e.bankAccount), "Bank account number"], ["IFSC", e.bankIfsc, "Bank IFSC"],
              ["PAN", e.pan], ["PF number (UAN)", e.uan], ["ESI number", e.esiNumber],
            ]} />
            <SummaryCard id={id} title="Personal and contact" tab="personal" missing={missing} items={[
              ["Official email", e.email], ["Personal email", e.personalEmail],
              ["Official phone", e.officialPhone], ["Personal mobile", e.phone, "Mobile number"], ["Date of birth", fmtDate(e.dateOfBirth)],
              ["Gender", e.gender ? e.gender[0].toUpperCase() + e.gender.slice(1) : null],
              ["Father's or spouse's name", e.fatherOrSpouseName], ["Current address", e.address, "Address"],
              ["Permanent home address", e.permanentAddress, "Permanent home address"],
              ["Emergency contact", [e.emergencyContactName, e.emergencyContactPhone].filter(Boolean).join(", ")],
            ]} />
            <SummaryCard id={id} title="Job" tab="job" missing={missing} items={[
              ["Employee code", e.empCode], ["Designation", e.designation], ["Department", e.department],
              ["Category", categoryLabel(e.category)], ["Joined", fmtDate(e.dateOfJoining), "Date of joining"],
              ...(e.dateOfExit ? [["Last working day", fmtDate(e.dateOfExit)] as [string, string | null]] : []),
            ]} />
          </div>
        </>
      )}

      {tab === "salary" && (
        <SectionForm e={e} section="salary" note={onPayroll
          ? "Type the monthly gross salary; it is split into Basic, HRA, Medical, Conveyance and Special automatically. Changes apply from the next payroll you calculate."
          : "This person is not on payroll, so salary is not used. Change that on the Job tab if they should get payslips."}>
          <SalarySection e={e} />
        </SectionForm>
      )}
      {tab === "bank" && (
        <SectionForm e={e} section="bank" note="Used for the bank transfer sheet and the PF and ESI files. Leave blank what you don't have yet.">
          <BankFields e={e} />
        </SectionForm>
      )}
      {tab === "work" && (
        <SectionForm e={e} section="work" note="Employment type, where they work and who they report to. Add offices in Settings, Offices.">
          <WorkFields e={e} offices={offices} managers={managers} />
        </SectionForm>
      )}
      {tab === "personal" && <SectionForm e={e} section="personal"><PersonalFields e={e} /></SectionForm>}
      {tab === "job" && <SectionForm e={e} section="job"><JobFields e={e} /></SectionForm>}

      {tab === "documents" && (
        <section className="card overflow-x-auto">
          <div className="border-b border-slate-100 p-5">
            <DocFilesForm action={uploadEmployeeDocument.bind(null, id)} submitLabel="Upload">
              <div>
                <label className="label" htmlFor="kind">Document</label>
                <select className="input" id="kind" name="kind" required defaultValue="">
                  <option value="" disabled>Choose…</option>
                  {Object.entries(DOC_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </div>
              <div className="grow">
                <label className="label" htmlFor="note">Note (optional)</label>
                <input className="input" id="note" name="note" maxLength={200} placeholder="e.g. Apr to Jun 2026, or 10th and 12th marksheets" />
              </div>
            </DocFilesForm>
            <p className="mt-2 text-xs text-slate-500">
              Pick several files at once (Aadhaar front and back, a few months of payslips, all certificates) and they are joined into one PDF.
              Up to 4 MB per upload; photos are shrunk automatically.
            </p>
          </div>
          {docs.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">No documents yet. Upload Aadhaar, PAN, letters and certificates here so they are all in one place.</p>
          ) : (
            <table className="table">
              <thead><tr><th>Document</th><th>File</th><th>Added</th><th></th></tr></thead>
              <tbody>
                {docs.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <div className="font-medium">{DOC_KINDS[d.kind as DocKind] ?? d.kind}</div>
                      {d.note && <div className="text-xs text-slate-500">{d.note}</div>}
                    </td>
                    <td>
                      <a className="text-brand-700 hover:underline" href={`/employees/documents/${d.id}`} target="_blank" rel="noreferrer">{d.fileName}</a>
                      <div className="text-xs text-slate-500">{Math.max(1, Math.round(d.size / 1024))} KB</div>
                    </td>
                    <td className="text-sm text-slate-600">
                      {d.createdAt.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}
                      {d.uploadedBy && <div className="text-xs text-slate-500">by {d.uploadedBy}</div>}
                    </td>
                    <td className="text-right">
                      {canCombine(d.mimeType) && (
                        <details className="mb-1 inline-block text-left">
                          <summary className="cursor-pointer text-sm text-brand-700 hover:underline">Add pages</summary>
                          <div className="mt-2 w-80">
                            <DocFilesForm action={addPagesToDocument.bind(null, d.id)} submitLabel="Add" compact />
                          </div>
                        </details>
                      )}
                      <form action={deleteEmployeeDocument.bind(null, d.id)}>
                        <SubmitButton className="text-sm text-red-700 hover:underline" pendingText="Removing…" confirm="Remove this document? It can't be brought back.">Remove</SubmitButton>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {tab === "payslips" && (
        <section className="card overflow-x-auto">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
            <p className="text-sm text-slate-500">Payslips from payroll months. Need one for a month outside payroll?</p>
            <Link href={`/payroll/payslip-maker?employee=${id}`} className="btn-secondary px-3! py-1.5!">Make a payslip</Link>
          </div>
          {slips.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">No payslips yet.</p>
          ) : (
            <table className="table">
              <thead><tr><th>Month</th><th className="text-right">Gross</th><th className="text-right">Take-home</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {slips.map((s) => (
                  <tr key={s.id}>
                    <td>{periodLabel(s.year, s.month)}</td>
                    <td className="text-right">{rupees(s.gross)}</td>
                    <td className="text-right font-medium">{rupees(s.net)}</td>
                    <td>{s.status === "finalized" ? "Finalized" : "Draft"}</td>
                    <td className="text-right"><a className="text-brand-700 hover:underline" href={`/payslips/${s.id}/pdf`} target="_blank">View payslip</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {tab === "login" && (
        <section className="card space-y-4 p-5">
          <div>
            <h2 className="font-semibold">Employee login</h2>
            <p className="text-sm text-slate-500">
              {login ? `Can sign in as ${login.email} to see their payslips and apply for leave. Set a new password below to reset it.`
                : "No login yet. Create one so this person can see their own payslips and apply for leave."}
            </p>
            {login && (
              <p className="mt-2 text-sm text-slate-600">
                Roles: <span className="font-medium">{roleLabels(cleanRoles(login.roles))}</span>
                {!login.active && <span className="badge ml-2 bg-slate-100 text-slate-600">Deactivated</span>}
                {" · "}<Link className="text-brand-700 hover:underline" href={`/settings/users/${login.id}`}>Change roles in Users and roles</Link>
              </p>
            )}
          </div>
          <form action={setPortalAccess.bind(null, id)} className="grid gap-3 sm:grid-cols-3 sm:items-end">
            <div>
              <label className="label" htmlFor="loginEmail">Login email</label>
              <input className="input" id="loginEmail" name="loginEmail" type="email" required defaultValue={login?.email ?? e.email ?? ""} />
            </div>
            <div>
              <label className="label" htmlFor="loginPassword">Password (8+ characters)</label>
              <input className="input" id="loginPassword" name="loginPassword" type="password" minLength={8} required />
            </div>
            <SubmitButton className="btn-secondary" pendingText="Saving…">{login ? "Update login" : "Create login"}</SubmitButton>
          </form>
        </section>
      )}
    </div>
  );
}
