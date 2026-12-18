import { desc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { PageHeader } from "@/components/page-header";
import { EventForm } from "@/components/santa/event-form";
import { requirePermission } from "@/lib/auth";
import { updateEvent } from "../../actions";

export default async function EditSanta({ params, searchParams }: PageProps<"/secret-santa/[id]/edit">) {
  await requirePermission("santa");
  const id = Number((await params).id);
  const { error } = await searchParams;
  const e = Number.isInteger(id) ? await db.query.santaEvents.findFirst({ where: eq(schema.santaEvents.id, id) }) : undefined;
  if (!e) notFound();
  const past = await db.select({ id: schema.santaEvents.id, name: schema.santaEvents.name }).from(schema.santaEvents).orderBy(desc(schema.santaEvents.createdAt));
  const locked = e.status !== "open";
  return (
    <div className="max-w-3xl">
      <PageHeader back={{ href: `/secret-santa/${id}`, label: e.name }} title="Edit event"
        subtitle={locked ? "Names are drawn, so the budget, reply date and rules are fixed. You can still change the place, time and note." : "Changes show on everyone's link straight away."} />
      <Flash error={error} />
      <EventForm action={updateEvent.bind(null, id)} event={e} locked={locked} pastEvents={past} />
    </div>
  );
}
