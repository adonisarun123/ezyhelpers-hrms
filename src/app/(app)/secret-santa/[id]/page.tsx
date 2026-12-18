import Link from "next/link";
import { and, asc, eq, notInArray } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { PageHeader } from "@/components/page-header";
import { DownloadIcon } from "@/components/icons";
import { SubmitButton } from "@/components/submit-button";
import { SendLink } from "@/components/santa/send-link";
import { requirePermission } from "@/lib/auth";
import { phoneKey } from "@/lib/hiring/keys";
import { whatsappLink } from "@/lib/hiring/reminders";
import { MIN_PEOPLE } from "@/lib/santa/draw";
import { eventToken, linkBase, linkToken, progressByPerson } from "@/lib/santa/service";
import { FORMATS, groupMessage, inviteMessage, istDateTime, mailtoLink, reminderMessage, RULE_LABELS, rupeeRange, STATUS_INFO } from "@/lib/santa/text";
import {
  addExclusion, addLateJoiner, addPeople, deleteEvent, drawNames, markSent, newLink, removeExclusion, removePerson, resetDraw, setEventStatus,
} from "../actions";

const COMPANY = process.env.COMPANY_NAME ?? "EzyHelpers";

const FILTERS = {
  all: "Everyone",
  waiting: "No reply yet",
  joined: "Joined",
  declined: "Said no",
  late: "Waiting to be added",
  notopened: "Card not opened",
  notbought: "Gift not bought",
  notreceived: "Gift not received",
} as const;
type Filter = keyof typeof FILTERS;

const REPLY: Record<string, { label: string; tone: string }> = {
  pending: { label: "No reply yet", tone: "bg-amber-50 text-amber-800" },
  joined: { label: "Joined", tone: "bg-emerald-50 text-emerald-800" },
  declined: { label: "Said no", tone: "bg-slate-100 text-slate-600" },
  removed: { label: "Removed", tone: "bg-red-50 text-red-700" },
};
const GIFT: Record<string, string> = { none: "Not bought", purchased: "Bought", handed_over: "Handed over" };

export default async function SantaEventPage({ params, searchParams }: PageProps<"/secret-santa/[id]">) {
  await requirePermission("santa");
  const id = Number((await params).id);
  const sp = await searchParams;
  const E = schema.santaEvents, P = schema.santaParticipants, X = schema.santaExclusions, emp = schema.employees;
  const e = Number.isInteger(id) ? await db.query.santaEvents.findFirst({ where: eq(E.id, id) }) : undefined;
  if (!e) notFound();

  const [people, progress, exclusions, base] = await Promise.all([
    db.select({ p: P, phone: emp.phone, email: emp.email }).from(P).leftJoin(emp, eq(emp.id, P.employeeId))
      .where(eq(P.eventId, id)).orderBy(asc(P.name)),
    progressByPerson(id),
    db.select().from(X).where(eq(X.eventId, id)),
    linkBase(),
  ]);
  const inEventIds = people.map((r) => r.p.employeeId).filter((x): x is number => x != null);
  const [available, offices] = await Promise.all([
    db.select({ id: emp.id, name: emp.name, department: emp.department, officeId: emp.officeId }).from(emp)
      .where(inEventIds.length ? and(eq(emp.status, "active"), notInArray(emp.id, inEventIds)) : eq(emp.status, "active")).orderBy(asc(emp.name)),
    db.select().from(schema.offices).where(eq(schema.offices.active, true)).orderBy(asc(schema.offices.name)),
  ]);
  const departments = [...new Set(available.map((a) => a.department).filter((d): d is string => !!d))].sort();
  const nameOf = new Map(people.map((r) => [r.p.id, r.p.name]));

  const drawn = e.status === "drawn";
  const ended = e.status === "closed" || e.status === "cancelled";
  const listed = people.filter((r) => r.p.rsvp !== "removed");
  const c = {
    total: listed.length,
    sent: listed.filter((r) => r.p.linkSentAt).length,
    claimed: listed.filter((r) => r.p.claimedAt).length,
    joined: listed.filter((r) => r.p.rsvp === "joined").length,
    declined: listed.filter((r) => r.p.rsvp === "declined").length,
    waiting: listed.filter((r) => r.p.rsvp === "pending").length,
    wishlist: listed.filter((r) => r.p.rsvp === "joined" && (r.p.wishlist.length > 0 || r.p.likes)).length,
    inDraw: progress.size,
    opened: [...progress.values()].filter((x) => x.opened).length,
    bought: [...progress.values()].filter((x) => x.gift !== "none").length,
    handed: [...progress.values()].filter((x) => x.gift === "handed_over").length,
    received: [...progress.values()].filter((x) => x.received).length,
  };
  const late = listed.filter((r) => r.p.rsvp === "joined" && !progress.has(r.p.id));

  const filter: Filter = typeof sp.show === "string" && sp.show in FILTERS ? (sp.show as Filter) : "all";
  const match = (r: (typeof people)[number]) => {
    const pr = progress.get(r.p.id);
    switch (filter) {
      case "waiting": return r.p.rsvp === "pending";
      case "joined": return r.p.rsvp === "joined";
      case "declined": return r.p.rsvp === "declined" || r.p.rsvp === "removed";
      case "late": return r.p.rsvp === "joined" && !pr;
      case "notopened": return !!pr && !pr.opened;
      case "notbought": return !!pr && pr.gift === "none";
      case "notreceived": return !!pr && !pr.received;
      default: return true;
    }
  };
  const rows = people.filter(match);
  const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 1000) / 10}%` : "");

  const message = (r: (typeof people)[number]) => {
    const link = `${base}/santa/${linkToken(r.p)}`;
    const m = { name: r.p.name, event: e.name, budget: rupeeRange(e.budgetMin, e.budgetMax), link, company: COMPANY,
      deadline: e.rsvpDeadline ? istDateTime(e.rsvpDeadline) : undefined, exchange: e.exchangeAt ? istDateTime(e.exchangeAt) : undefined };
    const pr = progress.get(r.p.id);
    if (!r.p.linkSentAt || (!pr && r.p.rsvp === "pending")) return !r.p.linkSentAt ? inviteMessage(m) : reminderMessage({ ...m, kind: "rsvp" });
    if (pr && !pr.opened) return reminderMessage({ ...m, kind: "drawn" });
    if (pr && pr.gift === "none") return reminderMessage({ ...m, kind: "gift" });
    if (pr && !pr.received) return reminderMessage({ ...m, kind: "received" });
    return inviteMessage(m);
  };

  const next = (() => {
    if (e.status === "cancelled") return { title: "This event was cancelled", body: "Links tell people it's cancelled. Reopen it below if that was a mistake." };
    if (e.status === "closed") return { title: "This event is finished", body: "Links show a thank-you note. Delete the event below when you no longer need its data." };
    if (c.total === 0) return { title: "Add the people you want to invite", body: "Pick everyone, an office, a department, or individual people below." };
    if (!drawn && e.simpleMode) return { title: c.total >= MIN_PEOPLE ? "Draw names, then post the group link" : `Add at least ${MIN_PEOPLE} people`, body: "Simple mode: everyone on the list is in, nobody has to reply. Draw names first, then post the group link in WhatsApp. People tap their name, set a PIN and unwrap their match." };
    if (!drawn && c.sent + c.claimed < c.total && c.joined + c.declined === 0) return { title: "Share the group link", body: "Post the group link below in the office WhatsApp group, or send personal links one by one from the list. Never post personal links in a group." };
    if (!drawn) return { title: c.joined >= MIN_PEOPLE ? "Draw names when you're ready" : `Waiting for at least ${MIN_PEOPLE} people to join`, body: `${c.joined} joined, ${c.waiting} haven't replied yet. Only people who joined are in the draw. Drawing stops new replies.` };
    if (late.length) return { title: `${late.length} ${late.length === 1 ? "person wants" : "people want"} to join after the draw`, body: "Use Add to draw next to their name. It fits them in without changing anyone who has already bought a gift." };
    if (c.opened < c.inDraw) return { title: `${c.inDraw - c.opened} ${c.inDraw - c.opened === 1 ? "person hasn't" : "people haven't"} opened their gift tag`, body: "Send them a reminder from the Card not opened list." };
    return { title: "Everyone has their person", body: "Nudge anyone whose gift isn't bought or received yet. Finish the event after the exchange." };
  })();

  return (
    <div className="space-y-6">
      <PageHeader back={{ href: "/secret-santa", label: "Secret Santa" }}
        title={<span className="flex flex-wrap items-center gap-3">{e.name}<span className={`badge ${STATUS_INFO[e.status]?.tone ?? ""}`}>{STATUS_INFO[e.status]?.label}</span></span>}
        subtitle={[rupeeRange(e.budgetMin, e.budgetMax), e.exchangeAt && `Exchange ${istDateTime(e.exchangeAt)}`, FORMATS[e.format as keyof typeof FORMATS], e.place, e.rsvpDeadline && !drawn && `Replies close ${istDateTime(e.rsvpDeadline)}`].filter(Boolean).join(" · ")}
        actions={<>
          <Link href={`/secret-santa/${id}/edit`} className="btn-secondary">Edit</Link>
          <a href={`/secret-santa/${id}/links.csv`} className="btn-secondary"><DownloadIcon className="h-4 w-4" /> Links (CSV)</a>
        </>} />
      <Flash ok={sp.ok} error={sp.error} />

      <section className="card flex flex-wrap items-center justify-between gap-4 border-brand-200 bg-brand-50/60 p-5">
        <div className="min-w-0 max-w-2xl">
          <p className="text-xs font-medium text-brand-700">Next step</p>
          <h2 className="text-lg font-semibold text-slate-900">{next.title}</h2>
          <p className="text-sm text-slate-600">{next.body}</p>
          {drawn && e.drawSummary && <p className="mt-1 text-xs text-slate-500">Draw: {e.drawSummary}</p>}
        </div>
        {e.status === "open" && c.total > 0 && (
          <form action={drawNames.bind(null, id)}>
            <SubmitButton pendingText="Drawing…" className="btn" confirm={e.simpleMode ? `Draw names for all ${c.joined + c.waiting} people on the list?` : `Draw names for the ${c.joined} people who joined? ${c.waiting ? `${c.waiting} who haven't replied will be left out. ` : ""}Replies close now.`}>
              Draw names ({e.simpleMode ? c.joined + c.waiting : c.joined})
            </SubmitButton>
          </form>
        )}
      </section>

      {!ended && c.total > 0 && (() => {
        const groupLink = `${base}/santa/e/${eventToken(id)}`;
        const gm = groupMessage({ event: e.name, budget: rupeeRange(e.budgetMin, e.budgetMax), link: groupLink, company: COMPANY, simple: e.simpleMode,
          deadline: e.rsvpDeadline ? istDateTime(e.rsvpDeadline) : undefined, exchange: e.exchangeAt ? istDateTime(e.exchangeAt) : undefined });
        return (
          <section className="card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 max-w-2xl">
                <h2 className="font-semibold text-slate-900">One link for the office WhatsApp group</h2>
                <p className="text-sm text-slate-600">Everyone opens the same link, taps their own name and sets a 4-digit PIN. Names can only be picked before the draw. {c.claimed} of {c.total} have picked their name.</p>
                <p className="mt-2 truncate font-mono text-xs text-slate-500">{groupLink}</p>
              </div>
              <SendLink text={gm} whatsapp={`https://wa.me/?text=${encodeURIComponent(gm)}`} mail={null} copyLabel="Copy group message" />
            </div>
          </section>
        );
      })()}

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(drawn || ended) && c.inDraw > 0 ? (
          <>
            <Tile label="Opened their tag" value={`${c.opened} of ${c.inDraw}`} sub={pct(c.opened, c.inDraw)} href="?show=notopened" />
            <Tile label="Gift bought" value={`${c.bought} of ${c.inDraw}`} sub={pct(c.bought, c.inDraw)} href="?show=notbought" />
            <Tile label="Handed over" value={`${c.handed} of ${c.inDraw}`} sub={pct(c.handed, c.inDraw)} />
            <Tile label="Got their gift" value={`${c.received} of ${c.inDraw}`} sub={pct(c.received, c.inDraw)} href="?show=notreceived" />
          </>
        ) : (
          <>
            {e.simpleMode ? <Tile label="On the list" value={String(c.joined + c.waiting)} sub="Everyone is in" /> : <>
            <Tile label="Links sent" value={`${c.sent} of ${c.total}`} sub={pct(c.sent, c.total)} />
            <Tile label="Joined" value={String(c.joined)} sub={c.joined ? `${c.wishlist} added a wishlist` : ""} href="?show=joined" />
            <Tile label="Said no" value={String(c.declined)} href="?show=declined" />
            <Tile label="No reply yet" value={String(c.waiting)} href="?show=waiting" />
            </>}
          </>
        )}
      </section>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap gap-1 border-b border-slate-200 p-3">
          {(Object.keys(FILTERS) as Filter[]).filter((f) => (drawn || ended) || !["late", "notopened", "notbought", "notreceived"].includes(f)).map((f) => (
            <Link key={f} href={f === "all" ? `/secret-santa/${id}` : `?show=${f}`} aria-current={filter === f ? "page" : undefined}
              className={`rounded-full px-3 py-1 text-sm ${filter === f ? "bg-brand-700 text-white" : "text-slate-600 hover:bg-slate-100"}`}>{FILTERS[f]}</Link>
          ))}
        </div>
        {rows.length === 0 ? <p className="p-6 text-center text-sm text-slate-500">Nobody here.</p> : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Name</th><th>Reply</th>{(drawn || ended) && <th>Progress</th>}<th>Send link</th><th className="sr-only">More</th></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const pr = progress.get(r.p.id);
                  const text = message(r);
                  const pk = phoneKey(r.phone);
                  return (
                    <tr key={r.p.id}>
                      <td>
                        <div className="font-medium text-slate-900">{r.p.name}</div>
                        <div className="text-xs text-slate-500">{r.p.department ?? ""}</div>
                      </td>
                      <td>
                        <span className={`badge ${REPLY[r.p.rsvp]?.tone ?? ""}`}>{REPLY[r.p.rsvp]?.label ?? r.p.rsvp}</span>
                        {r.p.rsvp === "joined" && (r.p.wishlist.length > 0 || r.p.likes) && <div className="mt-1 text-xs text-slate-500">Wishlist added</div>}
                        {r.p.claimedAt && <div className="mt-1 text-xs text-slate-500">Picked their name{r.p.claimEmail ? ` · ${r.p.claimEmail}` : ""}{r.p.pinFails >= 5 ? " · PIN locked" : ""}</div>}
                      </td>
                      {(drawn || ended) && (
                        <td className="text-xs text-slate-600">
                          {pr ? (
                            <ul className="space-y-0.5">
                              <li>{pr.opened ? "✓ Opened tag" : "○ Tag not opened"}</li>
                              <li>{pr.gift === "none" ? "○ " : "✓ "}{GIFT[pr.gift]}</li>
                              <li>{pr.received ? "✓ Got their gift" : "○ Gift not received"}</li>
                            </ul>
                          ) : r.p.rsvp === "joined" ? (
                            drawn ? <form action={addLateJoiner.bind(null, id, r.p.id)}><SubmitButton className="btn !px-3 !py-1 text-xs" pendingText="Adding…">Add to draw</SubmitButton></form> : "Not in the draw"
                          ) : "Not in the draw"}
                        </td>
                      )}
                      <td>
                        {r.p.rsvp === "removed" || ended ? <span className="text-xs text-slate-400">—</span> : (
                          <>
                            <SendLink text={text} whatsapp={pk ? whatsappLink(pk, text) : null}
                              mail={r.email ? mailtoLink(r.email, `${e.name}: your Secret Santa link`, text) : null}
                              markSent={markSent.bind(null, id, r.p.id)} />
                            <div className="mt-1 text-xs text-slate-400">{r.p.linkSentAt ? `Sent ${istDateTime(r.p.linkSentAt)}` : "Not sent yet"}{r.p.lastSeenAt ? " · has used their link" : ""}</div>
                          </>
                        )}
                      </td>
                      <td className="text-right">
                        {r.p.rsvp !== "removed" && !ended && (
                          <details className="relative inline-block text-left">
                            <summary className="cursor-pointer list-none rounded-md px-2 py-1 text-sm text-slate-500 hover:bg-slate-100">More</summary>
                            <div className="absolute right-0 z-10 mt-1 w-64 space-y-3 rounded-lg border border-slate-200 bg-white p-3 text-left shadow-lg">
                              <form action={newLink.bind(null, id, r.p.id)}>
                                <SubmitButton className="btn-secondary w-full !py-1 text-xs" confirm={`Reset ${r.p.name}'s link and PIN? Their old link stops working and their name can be picked again on the group link.`}>Reset link and PIN</SubmitButton>
                              </form>
                              <form action={removePerson.bind(null, id, r.p.id)} className="space-y-2">
                                {pr && <label className="flex gap-2 text-xs text-slate-600"><input type="checkbox" name="force" className="accent-red-600" /> Even if their Santa already bought a gift</label>}
                                <SubmitButton className="btn-danger w-full !py-1 text-xs" confirm={pr ? `Take ${r.p.name} out of the draw? Their Santa will get a new person.` : `Remove ${r.p.name}?`}>
                                  {pr ? "Take out of the draw" : "Remove"}
                                </SubmitButton>
                              </form>
                            </div>
                          </details>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {!ended && (
        <section className="card p-5">
          <h2 className="font-semibold text-slate-900">Add people</h2>
          <p className="mb-4 text-sm text-slate-500">{drawn ? "People added now can say yes on their link, then you add them to the draw." : "Only active employees are listed. Adding doesn't send anything; you send links from the list above."}</p>
          {available.length === 0 ? <p className="text-sm text-slate-500">Every active employee is already on the list.</p> : (
            <div className="space-y-4">
              <form action={addPeople.bind(null, id)} className="flex flex-wrap items-end gap-2">
                <div className="min-w-56 flex-1"><label className="label" htmlFor="who">Add a group</label>
                  <select id="who" name="who" className="input" defaultValue="all">
                    <option value="all">Everyone active ({available.length} not yet added)</option>
                    {offices.length > 0 && <optgroup label="Office">{offices.map((o) => <option key={o.id} value={`office:${o.id}`}>{o.name}</option>)}</optgroup>}
                    {departments.length > 0 && <optgroup label="Department">{departments.map((d) => <option key={d} value={`dept:${d}`}>{d}</option>)}</optgroup>}
                  </select></div>
                <SubmitButton pendingText="Adding…">Add group</SubmitButton>
              </form>
              <details>
                <summary className="cursor-pointer text-sm font-medium text-brand-700">Or pick people one by one</summary>
                <form action={addPeople.bind(null, id)} className="mt-3">
                  <input type="hidden" name="who" value="picked" />
                  <div className="grid max-h-80 gap-1 overflow-y-auto rounded-lg border border-slate-200 p-2 sm:grid-cols-2">
                    {available.map((a) => (
                      <label key={a.id} className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-slate-50">
                        <input type="checkbox" name="employeeId" value={a.id} className="accent-brand-600" />
                        <span>{a.name}{a.department ? <span className="text-slate-400"> · {a.department}</span> : null}</span>
                      </label>
                    ))}
                  </div>
                  <SubmitButton className="btn mt-3" pendingText="Adding…">Add ticked people</SubmitButton>
                </form>
              </details>
            </div>
          )}
        </section>
      )}

      <section className="card p-5">
        <h2 className="font-semibold text-slate-900">Keep apart</h2>
        <p className="mb-4 text-sm text-slate-500">People who shouldn&apos;t get each other, for example family members or a couple. Rules: department {RULE_LABELS[e.ruleDepartment as "off"]?.toLowerCase()}, manager {RULE_LABELS[e.ruleManager as "off"]?.toLowerCase()}, no giving back {RULE_LABELS[e.ruleMutual as "off"]?.toLowerCase()}.</p>
        {exclusions.length > 0 && (
          <ul className="mb-4 divide-y divide-slate-100 rounded-lg border border-slate-200">
            {exclusions.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span>{nameOf.get(x.fromId)} {x.bothWays ? "and" : "doesn't give to"} {nameOf.get(x.toId)}{x.bothWays ? " don't get each other" : ""}</span>
                {e.status === "open" && <form action={removeExclusion.bind(null, id, x.id)}><SubmitButton className="text-xs text-red-700 hover:underline">Remove</SubmitButton></form>}
              </li>
            ))}
          </ul>
        )}
        {e.status === "open" && listed.length >= 2 && (
          <form action={addExclusion.bind(null, id)} className="grid gap-2 sm:grid-cols-[1fr_auto_1fr_auto] sm:items-end">
            <div><label className="label" htmlFor="fromId">Person</label>
              <select id="fromId" name="fromId" className="input" required>{listed.map((r) => <option key={r.p.id} value={r.p.id}>{r.p.name}</option>)}</select></div>
            <div><label className="label" htmlFor="bothWays">&nbsp;</label>
              <select id="bothWays" name="bothWays" className="input"><option value="both">and</option><option value="one">mustn&apos;t give to</option></select></div>
            <div><label className="label" htmlFor="toId">Person</label>
              <select id="toId" name="toId" className="input" required defaultValue={listed[1]?.p.id}>{listed.map((r) => <option key={r.p.id} value={r.p.id}>{r.p.name}</option>)}</select></div>
            <SubmitButton className="btn-secondary">Keep apart</SubmitButton>
          </form>
        )}
      </section>

      <section className="card space-y-5 p-5">
        <h2 className="font-semibold text-slate-900">Finish, reset or delete</h2>
        <div className="flex flex-wrap gap-2">
          {drawn && <form action={setEventStatus.bind(null, id, "closed")}><SubmitButton className="btn-secondary" confirm="Mark the exchange as finished? Links will show a thank-you note.">Finish event</SubmitButton></form>}
          {!ended && <form action={setEventStatus.bind(null, id, "cancelled")}><SubmitButton className="btn-danger" confirm="Cancel this Secret Santa? Links will say it's cancelled. Nobody's person is shown.">Cancel event</SubmitButton></form>}
          {ended && <form action={setEventStatus.bind(null, id, "open")}><SubmitButton className="btn-secondary">Reopen</SubmitButton></form>}
        </div>
        {drawn && (
          <form action={resetDraw.bind(null, id)} className="rounded-lg border border-amber-200 bg-amber-50/50 p-4">
            <h3 className="text-sm font-semibold text-slate-900">Reset the draw</h3>
            <p className="mb-2 text-sm text-slate-600">{c.opened} of {c.inDraw} people have already seen their person; they can&apos;t unsee it. Only possible while no gift is marked bought. Type <b>{e.name}</b> to confirm.</p>
            <div className="flex flex-wrap gap-2"><input name="confirm" className="input max-w-xs" autoComplete="off" aria-label="Event name" />
              <SubmitButton className="btn-danger">Reset draw</SubmitButton></div>
          </form>
        )}
        <form action={deleteEvent.bind(null, id)} className="rounded-lg border border-red-200 p-4">
          <h3 className="text-sm font-semibold text-slate-900">Delete event and all its data</h3>
          <p className="mb-2 text-sm text-slate-600">Removes replies, wishlists and the draw for good, and turns off every link. Type <b>{e.name}</b> to confirm.</p>
          <div className="flex flex-wrap gap-2"><input name="confirm" className="input max-w-xs" autoComplete="off" aria-label="Event name" />
            <SubmitButton className="btn-danger">Delete</SubmitButton></div>
        </form>
      </section>
    </div>
  );
}

function Tile({ label, value, sub, href }: { label: string; value: string; sub?: string; href?: string }) {
  const body = (
    <>
      <div className="stat-label">{label}</div>
      <div className="mt-1 text-2xl font-semibold text-slate-900">{value}</div>
      {sub ? <div className="text-xs text-slate-500">{sub}</div> : null}
    </>
  );
  return href ? <Link href={href} className="card block p-4 hover:border-brand-300">{body}</Link> : <div className="card p-4">{body}</div>;
}
