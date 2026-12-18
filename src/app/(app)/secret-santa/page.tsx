import Link from "next/link";
import { desc, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { EmptyState, PageHeader } from "@/components/page-header";
import { PlusIcon } from "@/components/icons";
import { requirePermission } from "@/lib/auth";
import { istDateTime, rupeeRange, STATUS_INFO } from "@/lib/santa/text";

export const metadata = { title: "Secret Santa" };

export default async function SantaList({ searchParams }: PageProps<"/secret-santa">) {
  await requirePermission("santa");
  const { ok } = await searchParams;
  const E = schema.santaEvents, P = schema.santaParticipants;
  const events = await db.select({
    e: E,
    total: sql<number>`(select count(*)::int from ${P} where ${P.eventId} = ${E.id} and ${P.rsvp} <> 'removed')`,
    joined: sql<number>`(select count(*)::int from ${P} where ${P.eventId} = ${E.id} and ${P.rsvp} = 'joined')`,
  }).from(E).orderBy(desc(E.createdAt));

  return (
    <div>
      <PageHeader title="Secret Santa" subtitle="Run a gift exchange. Staff take part through a private link, no login needed. Nobody here can see who got whom."
        actions={<Link href="/secret-santa/new" className="btn"><PlusIcon className="h-4 w-4" /> New event</Link>} />
      <Flash ok={ok} />
      {events.length === 0 ? (
        <div className="card">
          <EmptyState title="No Secret Santa yet" action={<Link href="/secret-santa/new" className="btn">Start one</Link>}>
            Set a budget and date, pick who to invite, and send each person their private link on WhatsApp or email.
          </EmptyState>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {events.map(({ e, total, joined }) => (
            <Link key={e.id} href={`/secret-santa/${e.id}`} className="card block p-5 transition hover:border-brand-300 hover:shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <h2 className="font-semibold text-slate-900">{e.name}</h2>
                <span className={`badge ${STATUS_INFO[e.status]?.tone ?? ""}`}>{STATUS_INFO[e.status]?.label ?? e.status}</span>
              </div>
              <p className="mt-1 text-sm text-slate-500">{rupeeRange(e.budgetMin, e.budgetMax)}{e.exchangeAt ? ` · ${istDateTime(e.exchangeAt)}` : ""}</p>
              <p className="mt-3 text-sm text-slate-700"><span className="font-semibold">{joined}</span> of {total} invited have joined</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
