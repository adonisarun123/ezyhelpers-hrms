import { asc, eq, or } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { EventForm } from "@/components/events/event-form";
import { PageHeader } from "@/components/page-header";
import { requirePermission } from "@/lib/auth";
import { toIstInput } from "@/lib/santa/text";
import { updateEvent } from "../../actions";

export const metadata = { title: "Edit event" };

export default async function EditEvent({ params }: PageProps<"/events/[id]/edit">) {
  await requirePermission("events");
  const id = Number((await params).id);
  const e = Number.isInteger(id) ? await db.query.companyEvents.findFirst({ where: eq(schema.companyEvents.id, id) }) : undefined;
  if (!e) notFound();
  const O = schema.offices;
  const offices = await db.select({ id: O.id, name: O.name }).from(O)
    .where(e.officeId ? or(eq(O.active, true), eq(O.id, e.officeId)) : eq(O.active, true)).orderBy(asc(O.name));
  return (
    <div className="max-w-3xl">
      <PageHeader back={{ href: `/events/${id}`, label: e.title }} title="Edit event" subtitle="The link stays the same and shows your changes straight away." />
      <EventForm action={updateEvent.bind(null, id)} offices={offices} event={{
        title: e.title, details: e.details ?? "", place: e.place ?? "", officeId: e.officeId, choices: e.choices, allowMultiple: e.allowMultiple, commentPrompt: e.commentPrompt,
        startsAt: toIstInput(e.startsAt), endsAt: toIstInput(e.endsAt), repliesCloseAt: toIstInput(e.repliesCloseAt),
      }} />
    </div>
  );
}
