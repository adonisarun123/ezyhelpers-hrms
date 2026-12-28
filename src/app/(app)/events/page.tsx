import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { PlusIcon } from "@/components/icons";
import { EmptyState, PageHeader } from "@/components/page-header";
import { requirePermission } from "@/lib/auth";
import { isPast, replyState, STATUS_INFO, whenText } from "@/lib/events/rules";

export const metadata = { title: "Events" };

export default async function EventList({ searchParams }: PageProps<"/events">) {
  await requirePermission("events");
  const { ok } = await searchParams;
  const E = schema.companyEvents, R = schema.companyEventResponses;
  const rows = await db.select({ e: E, office: schema.offices.name, replies: sql<number>`(select count(*)::int from ${R} where ${R.eventId} = ${E.id})` })
    .from(E).leftJoin(schema.offices, eq(schema.offices.id, E.officeId)).orderBy(desc(E.id));
  const current = rows.filter((r) => !isPast(r.e) && r.e.status !== "cancelled")
    .sort((a, b) => (a.e.startsAt?.getTime() ?? Infinity) - (b.e.startsAt?.getTime() ?? Infinity) || b.e.id - a.e.id);
  const past = rows.filter((r) => !current.includes(r)).sort((a, b) => (b.e.startsAt ?? b.e.createdAt).getTime() - (a.e.startsAt ?? a.e.createdAt).getTime());

  const list = (items: typeof rows) => (
    <ul className="card divide-y divide-slate-100">
      {items.map(({ e, office, replies }) => {
        const st = STATUS_INFO[replyState(e)];
        return (
          <li key={e.id}>
            <Link href={`/events/${e.id}`} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-4 transition hover:bg-slate-50">
              <span className="min-w-0">
                <span className="block font-semibold text-slate-900">{e.title}</span>
                <span className="block text-sm text-slate-500">{[whenText(e) || "Date not fixed", e.place, office && `${office} office`].filter(Boolean).join(" · ")}</span>
              </span>
              <span className="flex items-center gap-4 text-sm text-slate-700">
                <span>{replies} {replies === 1 ? "reply" : "replies"}</span>
                <span className={`badge ${st.tone}`}>{st.label}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div>
      <PageHeader title="Events" subtitle="Announce an event, share one link on WhatsApp or email, and see who replied."
        actions={<Link href="/events/new" className="btn"><PlusIcon className="h-4 w-4" /> New event</Link>} />
      <Flash ok={ok} />
      {rows.length === 0 ? (
        <div className="card">
          <EmptyState title="No events yet" action={<Link href="/events/new" className="btn">Announce one</Link>}>
            Staff open the link, pick their name and tap an answer. They don&apos;t need a login.
          </EmptyState>
        </div>
      ) : (
        <div className="space-y-8">
          {current.length > 0 && <section><h2 className="mb-3 font-semibold">Coming up</h2>{list(current)}</section>}
          {past.length > 0 && <section><h2 className="mb-3 font-semibold">Past and cancelled</h2>{list(past)}</section>}
        </div>
      )}
    </div>
  );
}
