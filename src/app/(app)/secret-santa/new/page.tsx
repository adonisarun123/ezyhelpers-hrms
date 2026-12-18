import { desc } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { PageHeader } from "@/components/page-header";
import { EventForm } from "@/components/santa/event-form";
import { requirePermission } from "@/lib/auth";
import { createEvent } from "../actions";

export const metadata = { title: "New Secret Santa" };

export default async function NewSanta({ searchParams }: PageProps<"/secret-santa/new">) {
  await requirePermission("santa");
  const { error } = await searchParams;
  const past = await db.select({ id: schema.santaEvents.id, name: schema.santaEvents.name }).from(schema.santaEvents).orderBy(desc(schema.santaEvents.createdAt));
  return (
    <div className="max-w-3xl">
      <PageHeader back={{ href: "/secret-santa", label: "Secret Santa" }} title="New Secret Santa"
        subtitle="Set the budget, dates and rules. You add people and send their links on the next page." />
      <Flash error={error} />
      <EventForm action={createEvent} pastEvents={past} />
    </div>
  );
}
