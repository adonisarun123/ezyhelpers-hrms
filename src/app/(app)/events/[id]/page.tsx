import Link from "next/link";
import { asc, desc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { LinkedText } from "@/components/events/linked-text";
import { Flash } from "@/components/flash";
import { DownloadIcon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { SendLink } from "@/components/santa/send-link";
import { SubmitButton } from "@/components/submit-button";
import { requirePermission } from "@/lib/auth";
import { announceMessage, closesAt, dateTime, emailMessage, isPast, labelsFor, nudgeMessage, replyState, STATUS_INFO, whenText } from "@/lib/events/rules";
import { audienceWhere, eventToken } from "@/lib/events/service";
import { emailKey, phoneKey } from "@/lib/hiring/keys";
import { whatsappLink } from "@/lib/hiring/reminders";
import { linkBase } from "@/lib/santa/service";
import { mailtoLink } from "@/lib/santa/text";
import { deleteEvent, recordReply, removeReply, resetLink, setStatus } from "../actions";

const COMPANY = process.env.COMPANY_NAME ?? "EzyHelpers";
const SOURCE: Record<string, string> = { login: "Signed in", hr: "Added by HR" };

export const metadata = { title: "Event" };

export default async function EventPage({ params, searchParams }: PageProps<"/events/[id]">) {
  await requirePermission("events");
  const id = Number((await params).id);
  const sp = await searchParams;
  const E = schema.companyEvents, R = schema.companyEventResponses, emp = schema.employees;
  const e = Number.isInteger(id) ? await db.query.companyEvents.findFirst({ where: eq(E.id, id) }) : undefined;
  if (!e) notFound();

  const [replies, audience, office, base] = await Promise.all([
    db.select({ r: R, department: emp.department }).from(R).leftJoin(emp, eq(emp.id, R.employeeId)).where(eq(R.eventId, id)).orderBy(desc(R.updatedAt)),
    db.select({ id: emp.id, name: emp.name, department: emp.department, phone: emp.phone, officialPhone: emp.officialPhone, email: emp.email })
      .from(emp).where(audienceWhere(e)).orderBy(asc(emp.name)),
    e.officeId ? db.query.offices.findFirst({ where: eq(schema.offices.id, e.officeId) }) : undefined,
    linkBase(),
  ]);
  const replied = new Set(replies.map((x) => x.r.employeeId));
  const waiting = audience.filter((p) => !replied.has(p.id));
  const state = replyState(e);
  const past = isPast(e);
  const link = `${base}/e/${eventToken(e)}`;
  const msg = { ...e, link, company: COMPANY };
  const text = announceMessage(msg);
  const emails = [...new Set(audience.map((p) => emailKey(p.email)).filter((x): x is string => !!x))];
  const mail = !emails.length ? null : `mailto:?bcc=${emails.map(encodeURIComponent).join(",")}&subject=${encodeURIComponent(e.title)}&body=${encodeURIComponent(emailMessage(msg))}`;
  const show = typeof sp.show === "string" && e.choices.some((c) => c.id === sp.show) ? sp.show : null;
  const shown = show ? replies.filter((x) => x.r.choiceIds.includes(show)) : replies;
  const ends = closesAt(e);

  return (
    <div className="space-y-6">
      <PageHeader back={{ href: "/events", label: "Events" }}
        title={<span className="flex flex-wrap items-center gap-3">{e.title}<span className={`badge ${STATUS_INFO[state].tone}`}>{STATUS_INFO[state].label}</span></span>}
        subtitle={[whenText(e) || "Date not fixed", e.place, office ? `${office.name} office only` : "Everyone"].filter(Boolean).join(" · ")}
        actions={<>
          <Link href={`/events/${id}/edit`} className="btn-secondary">Edit</Link>
          <a href={`/events/${id}/replies.csv`} className="btn-secondary"><DownloadIcon className="h-4 w-4" /> Replies (Excel)</a>
        </>} />
      <Flash ok={sp.ok} error={sp.error} />

      {state !== "cancelled" && !past && (
        <section className="card border-brand-200 bg-brand-50/60 p-5">
          <h2 className="font-semibold text-slate-900">Share this event</h2>
          <p className="max-w-2xl text-sm text-slate-600">
            One link for everyone. People pick their name and tap an answer, with no login.
            {state === "open" ? ends && ` Replies close ${dateTime(ends)}.` : " Replies are closed, so the link only shows the details."}
          </p>
          <p className="my-3 truncate rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-600">{link}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            <SendLink text={text} whatsapp={`https://wa.me/?text=${encodeURIComponent(text)}`} mail={mail} />
            <SendLink text={link} whatsapp={null} mail={null} copyLabel="Copy link only" />
            {emails.length > 0 && <SendLink text={emails.join(", ")} whatsapp={null} mail={null} copyLabel={`Copy ${emails.length} email addresses`} />}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {mail && "Email opens your own mail app with staff in Bcc. "}{audience.length - emails.length > 0 && `${audience.length - emails.length} of ${audience.length} people have no official email on their profile.`}
          </p>
        </section>
      )}

      {e.details && <section className="card p-5 text-sm whitespace-pre-line text-slate-700"><LinkedText text={e.details} /></section>}

      <section className="card p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold text-slate-900">Replies</h2>
          <p className="text-sm text-slate-500">{audience.length - waiting.length} of {audience.length} staff have replied</p>
        </div>
        <ul className="mt-4 space-y-3">
          {e.choices.map((c) => {
            const n = replies.filter((x) => x.r.choiceIds.includes(c.id)).length;
            return (
              <li key={c.id}>
                <Link href={show === c.id ? `/events/${id}` : `/events/${id}?show=${c.id}`} scroll={false} aria-current={show === c.id ? "true" : undefined}
                  className="block rounded-lg p-2 -mx-2 hover:bg-slate-50 aria-[current]:bg-brand-50">
                  <span className="flex justify-between gap-4 text-sm"><span className="text-slate-800">{c.label}</span><span className="font-semibold tabular-nums">{n}</span></span>
                  <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-slate-100">
                    <span className="block h-full rounded-full bg-brand-500" style={{ width: `${replies.length ? (n / replies.length) * 100 : 0}%` }} />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
        {replies.length > 0 && (
          <div className="-mx-5 mt-5 overflow-x-auto border-t border-slate-100">
            <table className="table">
              <thead><tr><th>Name</th><th>Reply</th><th>Note</th><th>When</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {shown.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-slate-500">Nobody has picked this yet.</td></tr>}
                {shown.map(({ r, department }) => (
                  <tr key={r.id}>
                    <td><span className="font-medium text-slate-900">{r.name}</span>
                      <span className="block text-xs text-slate-500">{[r.employeeId ? department : "Not on the staff list", SOURCE[r.source]].filter(Boolean).join(" · ")}</span></td>
                    <td>{labelsFor(e.choices, r.choiceIds)}</td>
                    <td className="max-w-xs whitespace-pre-line text-slate-600">{r.comment}</td>
                    <td className="whitespace-nowrap text-slate-500">{dateTime(r.updatedAt)}</td>
                    <td className="text-right">
                      <form action={removeReply.bind(null, id, r.id)}>
                        <SubmitButton className="text-sm text-slate-500 hover:text-red-700" confirm={`Remove ${r.name}'s reply? They can reply again on the link.`}>Remove</SubmitButton>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {waiting.length > 0 && state !== "cancelled" && !past && (
        <details className="card p-5">
          <summary className="cursor-pointer font-semibold text-slate-900">No reply yet ({waiting.length})</summary>
          <ul className="mt-3 divide-y divide-slate-100">
            {waiting.map((p) => {
              const t = nudgeMessage({ ...msg, name: p.name });
              const phone = phoneKey(p.officialPhone) ?? phoneKey(p.phone), email = emailKey(p.email);
              return (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span>{p.name} {p.department && <span className="text-slate-500">· {p.department}</span>}</span>
                  {state === "open" && <SendLink text={t} whatsapp={phone ? whatsappLink(phone, t) : null} mail={email ? mailtoLink(email, e.title, t) : null} copyLabel="Copy reminder" />}
                </li>
              );
            })}
          </ul>
        </details>
      )}

      {state !== "cancelled" && (
        <details className="card p-5">
          <summary className="cursor-pointer font-semibold text-slate-900">Add or change a reply for someone</summary>
          <form action={recordReply.bind(null, id)} className="mt-4 max-w-lg space-y-4">
            <div><label className="label" htmlFor="employeeId">Person</label>
              <select id="employeeId" name="employeeId" className="input" required defaultValue="">
                <option value="" disabled>Pick a person</option>
                {audience.map((p) => <option key={p.id} value={p.id}>{p.name}{replied.has(p.id) ? " (replied)" : ""}</option>)}
              </select></div>
            <fieldset><legend className="label">Their answer</legend>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {e.choices.map((c) => (
                  <label key={c.id} className="flex items-center gap-2 text-sm">
                    <input type={e.allowMultiple ? "checkbox" : "radio"} name="choice" value={c.id} className="accent-brand-600" /> {c.label}
                  </label>
                ))}
              </div></fieldset>
            <div><label className="label" htmlFor="comment">Note (optional)</label><input id="comment" name="comment" className="input" maxLength={1000} /></div>
            <SubmitButton pendingText="Saving…">Save reply</SubmitButton>
          </form>
        </details>
      )}

      <section className="flex flex-wrap gap-2 border-t border-slate-200 pt-6">
        {e.status === "open"
          ? <form action={setStatus.bind(null, id, "closed")}><SubmitButton className="btn-secondary">Close replies</SubmitButton></form>
          : <form action={setStatus.bind(null, id, "open")}><SubmitButton className="btn-secondary">Reopen</SubmitButton></form>}
        <form action={resetLink.bind(null, id)}><SubmitButton className="btn-secondary" confirm="Make a new link? The one you already shared will stop working.">New link</SubmitButton></form>
        {e.status !== "cancelled" && <form action={setStatus.bind(null, id, "cancelled")}><SubmitButton className="btn-danger" confirm="Cancel this event? The link will say it's cancelled.">Cancel event</SubmitButton></form>}
        <form action={deleteEvent.bind(null, id)}><SubmitButton className="btn-danger" confirm={`Delete "${e.title}" and all ${replies.length} replies? This can't be undone.`}>Delete</SubmitButton></form>
      </section>
    </div>
  );
}
