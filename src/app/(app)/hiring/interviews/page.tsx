import Link from "next/link";
import { and, asc, desc, eq, gte, inArray, lt } from "drizzle-orm";
import { db, schema } from "@/db";
import { EmptyState, PageHeader } from "@/components/page-header";
import { Flash } from "@/components/flash";
import { ReminderButtons } from "@/components/hiring/reminder-buttons";
import { candidateReminder, panelReminder, whatsappLink } from "@/lib/hiring/reminders";
import { mailtoLink, mailtoMany } from "@/lib/hiring/template";
import { todayIst } from "@/lib/dates";
import { MODE, before, dateIst, one, timeIst } from "../fmt";

const { interviews, interviewFeedback, applications, candidates, jobOpenings, users } = schema;
const COMPANY = process.env.COMPANY_NAME ?? "EzyHelpers";
const istDay = (d: Date) => new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);

export default async function Interviews({ searchParams }: PageProps<"/hiring/interviews">) {
  const sp = await searchParams;
  const past = one(sp.show) === "past";
  const now = before(2 * 3600_000);
  const rows = await db.select({ iv: interviews, name: candidates.name, cid: candidates.id, phone: candidates.phone, phoneKey: candidates.phoneKey, email: candidates.email, job: jobOpenings.title })
    .from(interviews)
    .innerJoin(applications, eq(interviews.applicationId, applications.id))
    .innerJoin(candidates, eq(applications.candidateId, candidates.id))
    .innerJoin(jobOpenings, eq(applications.jobId, jobOpenings.id))
    .where(past ? lt(interviews.scheduledAt, now) : and(gte(interviews.scheduledAt, now), eq(interviews.status, "scheduled")))
    .orderBy(past ? desc(interviews.scheduledAt) : asc(interviews.scheduledAt)).limit(200);
  const pendingFeedback = await db.select({ id: interviews.id }).from(interviews)
    .where(and(lt(interviews.scheduledAt, now), eq(interviews.status, "scheduled")));

  const ids = rows.map((r) => r.iv.id);
  const fbCount = new Map<number, number>();
  if (ids.length) for (const f of await db.select({ i: interviewFeedback.interviewId }).from(interviewFeedback).where(inArray(interviewFeedback.interviewId, ids))) fbCount.set(f.i, (fbCount.get(f.i) ?? 0) + 1);

  // Reminders: interviews today (still ahead) and tomorrow, India time.
  const today = todayIst();
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const soon = past ? [] : rows.filter((r) => r.iv.scheduledAt > new Date() && [today, tomorrow].includes(istDay(r.iv.scheduledAt)));
  const panelIds = [...new Set(soon.flatMap((r) => r.iv.panelUserIds))];
  const panelMails = new Map(panelIds.length ? (await db.select({ id: users.id, email: users.email }).from(users).where(inArray(users.id, panelIds))).map((u) => [u.id, u.email]) : []);
  const appUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "";

  const byDay = new Map<string, typeof rows>();
  for (const r of rows) {
    const k = dateIst(r.iv.scheduledAt);
    byDay.set(k, [...(byDay.get(k) ?? []), r]);
  }

  return (
    <div>
      <PageHeader title="Interviews" subtitle={past ? "Past interviews" : "Coming up"}
        actions={<div className="flex gap-1 text-sm">
          <Link href="/hiring/interviews" className={`rounded-md px-3 py-1.5 ${!past ? "bg-brand-50 font-medium text-brand-700" : "text-slate-500"}`}>Upcoming</Link>
          <Link href="/hiring/interviews?show=past" className={`rounded-md px-3 py-1.5 ${past ? "bg-brand-50 font-medium text-brand-700" : "text-slate-500"}`}>Past</Link>
        </div>} />
      <Flash error={sp.error} ok={sp.ok} />
      {soon.length > 0 && (
        <section className="card mb-5 p-5">
          <h2 className="font-semibold">Send reminders</h2>
          <p className="mb-3 text-xs text-slate-500">Interviews today and tomorrow. Each button opens a ready message in your email or WhatsApp; you press send. Automatic reminders need an email or WhatsApp service set up first.</p>
          <ul className="divide-y divide-slate-100">
            {soon.map(({ iv, name, cid, email, phoneKey, job }) => {
              const v = { date: dateIst(iv.scheduledAt), time: timeIst(iv.scheduledAt), where: [MODE[iv.mode], iv.location].filter(Boolean).join(", ") };
              const cText = candidateReminder({ name, company: COMPANY, job, ...v });
              const pEmails = iv.panelUserIds.map((u) => panelMails.get(u)).filter((e): e is string => !!e);
              const pText = panelReminder({ candidate: name, job, round: iv.round, ...v, link: appUrl ? `${appUrl}/interviews` : "My interviews in the HRMS" });
              return (
                <li key={iv.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                  <div className="text-sm">
                    <Link href={`/hiring/candidates/${cid}`} className="font-medium hover:text-brand-700">{name}</Link>
                    <span className="text-slate-500"> · {istDay(iv.scheduledAt) === today ? "Today" : "Tomorrow"} {v.time} · {job}</span>
                  </div>
                  <ReminderButtons interviewId={iv.id}
                    candidateMail={email ? mailtoLink(email, `Reminder: your interview with ${COMPANY}`, cText) : null}
                    candidateWhatsapp={phoneKey ? whatsappLink(phoneKey, cText) : null}
                    panelMail={pEmails.length ? mailtoMany(pEmails, `Interview reminder: ${name}, ${v.date} ${v.time}`, pText) : null}
                    reminded={iv.remindedAt ? `${dateIst(iv.remindedAt)} ${timeIst(iv.remindedAt)}` : null} />
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {pendingFeedback.length > 0 && !past && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {pendingFeedback.length} past interview{pendingFeedback.length === 1 ? " needs" : "s need"} feedback. <Link href="/hiring/interviews?show=past" className="font-medium underline">Review them</Link>
        </p>
      )}
      {rows.length === 0 ? (
        <div className="card"><EmptyState title={past ? "No past interviews" : "No interviews scheduled"}>Schedule interviews from a candidate&apos;s page.</EmptyState></div>
      ) : (
        <div className="space-y-5">
          {[...byDay.entries()].map(([day, list]) => (
            <section key={day}>
              <h2 className="mb-2 text-sm font-semibold text-slate-600">{day}</h2>
              <div className="card divide-y divide-slate-100">
                {list.map(({ iv, name, cid, phone, job }) => (
                  <Link key={iv.id} href={`/hiring/candidates/${cid}`} className="flex flex-wrap items-center gap-4 px-4 py-3 hover:bg-slate-50">
                    <span className="w-20 font-medium tabular-nums text-brand-700">{timeIst(iv.scheduledAt)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-slate-900">{name}</span>
                      <span className="block text-xs text-slate-500">{job} · {iv.round} · {MODE[iv.mode]}{iv.location ? ` · ${iv.location}` : ""}{phone ? ` · ${phone}` : ""}</span>
                    </span>
                    {iv.interviewers && <span className="text-xs text-slate-500">With {iv.interviewers}</span>}
                    {past && <span className={`badge ${iv.status === "scheduled" ? "bg-amber-50 text-amber-800" : iv.status === "completed" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                      {iv.status === "scheduled" ? "Needs feedback" : iv.status === "no_show" ? "No show" : iv.status}{fbCount.get(iv.id) ? ` · ${fbCount.get(iv.id)} feedback` : ""}
                    </span>}
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
