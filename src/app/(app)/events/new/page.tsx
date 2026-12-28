import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { EventForm } from "@/components/events/event-form";
import { PageHeader } from "@/components/page-header";
import { requirePermission } from "@/lib/auth";
import { createEvent } from "../actions";

export const metadata = { title: "New event" };

export default async function NewEvent() {
  await requirePermission("events");
  const offices = await db.select({ id: schema.offices.id, name: schema.offices.name }).from(schema.offices)
    .where(eq(schema.offices.active, true)).orderBy(asc(schema.offices.name));
  return (
    <div className="max-w-3xl">
      <PageHeader back={{ href: "/events", label: "Events" }} title="New event"
        subtitle="Staff with a login see it on their home page as soon as you create it. You share the link on the next page." />
      <EventForm action={createEvent} offices={offices} />
    </div>
  );
}
