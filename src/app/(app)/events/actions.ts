"use server";
import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import type { EventChoice } from "@/db/schema";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import { checkPicked, readChoices } from "@/lib/events/rules";
import { newLinkKey } from "@/lib/events/service";
import { fromIstInput, short } from "@/lib/santa/text";

const { companyEvents: E, companyEventResponses: R, employees } = schema;

const page = (id: number) => `/events/${id}`;
function fail(path: string, msg: string): never {
  redirect(`${path}?error=${encodeURIComponent(msg)}`);
}
function done(path: string, msg: string): never {
  revalidatePath("/events");
  redirect(`${path}?ok=${encodeURIComponent(msg)}`);
}

async function loadEvent(id: number) {
  const e = await db.query.companyEvents.findFirst({ where: eq(E.id, id) });
  if (!e) redirect("/events");
  return e;
}

/** Reads the event form. Returns a message instead of redirecting, so HR never loses what they typed. */
async function eventFields(fd: FormData, existing: EventChoice[]) {
  const title = short(fd.get("title"), 120);
  if (!title) return { error: "Give the event a name." };
  const dates = { startsAt: "start", endsAt: "end", repliesCloseAt: "last reply" } as const;
  const when: Record<keyof typeof dates, Date | null> = { startsAt: null, endsAt: null, repliesCloseAt: null };
  for (const k of Object.keys(dates) as Array<keyof typeof dates>) {
    when[k] = fromIstInput(fd.get(k));
    if (fd.get(k) && !when[k]) return { error: `The ${dates[k]} date and time isn't valid.` };
  }
  const { startsAt, endsAt, repliesCloseAt } = when;
  if (endsAt && !startsAt) return { error: "Add a start date and time as well as an end." };
  if (startsAt && endsAt && endsAt <= startsAt) return { error: "The event needs to end after it starts." };
  const last = endsAt ?? startsAt;
  if (repliesCloseAt && last && repliesCloseAt > last) return { error: "Replies need to close before the event is over." };
  const read = readChoices(fd.getAll("choice_id").map(String), fd.getAll("choice_label").map(String), existing);
  if (!read.ok) return { error: read.message };
  const officeId = Number(fd.get("officeId")) || null;
  if (officeId && !(await db.query.offices.findFirst({ where: eq(schema.offices.id, officeId) }))) return { error: "Pick an office from the list." };
  return {
    values: {
      title, startsAt, endsAt, repliesCloseAt, officeId,
      details: short(fd.get("details"), 4000),
      place: short(fd.get("place"), 300),
      choices: read.choices,
      allowMultiple: fd.get("allowMultiple") === "on",
      commentPrompt: fd.get("askComment") === "on" ? short(fd.get("commentPrompt"), 200) ?? "Anything else you'd like to add?" : null,
      updatedAt: new Date(),
    },
  };
}

export async function createEvent(fd: FormData): Promise<{ error: string }> {
  const s = await requirePermission("events");
  const f = await eventFields(fd, []);
  if (!f.values) return { error: f.error };
  const [e] = await db.insert(E).values({ ...f.values, linkKey: newLinkKey(), createdBy: s.userId }).returning({ id: E.id });
  await audit("create", "company_event", e.id, `Announced event "${f.values.title}"`);
  done(page(e.id), "Event created. Now share the link below on WhatsApp or email.");
}

export async function updateEvent(id: number, fd: FormData): Promise<{ error: string }> {
  await requirePermission("events");
  const e = await loadEvent(id);
  const f = await eventFields(fd, e.choices);
  if (!f.values) return { error: f.error };
  const replies = await db.select({ ids: R.choiceIds }).from(R).where(eq(R.eventId, id));
  const gone = e.choices.find((c) => !f.values.choices.some((n) => n.id === c.id) && replies.some((r) => r.ids.includes(c.id)));
  if (gone) return { error: `People have already picked "${gone.label}", so it can't be removed. You can reword it instead.` };
  if (!f.values.allowMultiple && replies.some((r) => r.ids.length > 1)) return { error: "Some people have already picked more than one answer, so that setting has to stay on." };
  await db.update(E).set(f.values).where(eq(E.id, id));
  await audit("update", "company_event", id, `Edited event "${f.values.title}"`);
  done(page(id), "Saved. The link shows the new details straight away.");
}

export async function setStatus(id: number, status: "open" | "closed" | "cancelled") {
  await requirePermission("events");
  const e = await loadEvent(id);
  await db.update(E).set({ status, updatedAt: new Date() }).where(eq(E.id, id));
  await audit("update", "company_event", id, `Event "${e.title}" is now ${status}`);
  done(page(id), { open: "Reopened. If the closing date has passed, edit the event to change it.", closed: "Replies closed. The link still shows the event.", cancelled: "Event cancelled. The link now says so, but nobody is told automatically." }[status]);
}

export async function resetLink(id: number) {
  await requirePermission("events");
  await loadEvent(id);
  await db.update(E).set({ linkKey: newLinkKey() }).where(eq(E.id, id));
  await audit("update", "company_event", id, "Made a new event link (old link stops working)");
  done(page(id), "New link ready. The old one no longer works, so share this one. Replies so far are kept.");
}

/** HR records or corrects a reply for someone, e.g. a helper without a smartphone. */
export async function recordReply(id: number, fd: FormData) {
  await requirePermission("events");
  const e = await loadEvent(id);
  const emp = await db.query.employees.findFirst({ where: eq(employees.id, Number(fd.get("employeeId")) || 0), columns: { id: true, name: true } });
  if (!emp) fail(page(id), "Pick a person.");
  const picked = checkPicked(e, fd.getAll("choice"));
  if (!picked.ok) fail(page(id), picked.message);
  const set = { choiceIds: picked.ids, comment: short(fd.get("comment"), 1000), source: "hr", updatedAt: new Date() };
  await db.insert(R).values({ eventId: id, employeeId: emp.id, name: emp.name, ...set })
    .onConflictDoUpdate({ target: [R.eventId, R.employeeId], set: { ...set, comment: sql`coalesce(excluded.comment, ${R.comment})` } });
  await audit("update", "company_event", id, `Recorded ${emp.name}'s reply to "${e.title}"`);
  done(page(id), `Reply saved for ${emp.name}.`);
}

export async function removeReply(id: number, rid: number) {
  await requirePermission("events");
  const [r] = await db.delete(R).where(and(eq(R.id, rid), eq(R.eventId, id))).returning({ name: R.name });
  if (!r) fail(page(id), "That reply was already removed.");
  await audit("delete", "company_event", id, `Removed ${r.name}'s event reply`);
  done(page(id), `Removed ${r.name}'s reply. They can reply again on the link.`);
}

export async function deleteEvent(id: number) {
  await requirePermission("events");
  const e = await loadEvent(id);
  await db.delete(E).where(eq(E.id, id));
  await audit("delete", "company_event", id, `Deleted event "${e.title}" and its replies`);
  done("/events", "Event and its replies deleted.");
}
