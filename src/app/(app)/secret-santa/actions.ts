"use server";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import { addToDraw as planAdd, isRuleMode, removeFromDraw as planRemove } from "@/lib/santa/draw";
import { drawInputFor, drawPeople, liveLinks, newLinkKey, runDraw } from "@/lib/santa/service";
import { fromIstInput, isFormat, short } from "@/lib/santa/text";

const { santaEvents: E, santaParticipants: P, santaAssignments: A, santaExclusions: X, employees } = schema;

const page = (id: number) => `/secret-santa/${id}`;
function fail(path: string, msg: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}error=${encodeURIComponent(msg)}`);
}
function done(path: string, msg: string): never {
  revalidatePath("/secret-santa");
  redirect(`${path}${path.includes("?") ? "&" : "?"}ok=${encodeURIComponent(msg)}`);
}

async function loadEvent(id: number) {
  const e = await db.query.santaEvents.findFirst({ where: eq(E.id, id) });
  if (!e) redirect("/secret-santa");
  return e;
}

function rupee(v: FormDataEntryValue | null) {
  const s = String(v ?? "").replace(/[,₹\s]/g, "");
  if (!s) return null;
  const n = Number(s);
  return Number.isInteger(n) && n >= 0 && n <= 10_000_000 ? n : NaN;
}

function eventFields(fd: FormData, path: string, locked: boolean) {
  const name = short(fd.get("name"), 120);
  if (!name) fail(path, "Give the event a name.");
  const common = {
    name,
    instructions: short(fd.get("instructions"), 2000),
    place: short(fd.get("place"), 200),
    format: isFormat(fd.get("format")) ? (fd.get("format") as string) : "office",
    exchangeAt: fromIstInput(fd.get("exchangeAt")),
    updatedAt: new Date(),
  };
  if (locked) return common;
  const budgetMin = rupee(fd.get("budgetMin"));
  const budgetMax = rupee(fd.get("budgetMax"));
  if (budgetMax == null || Number.isNaN(budgetMax) || budgetMax <= 0) fail(path, "Enter the most someone should spend, in rupees.");
  if (Number.isNaN(budgetMin) || (budgetMin != null && budgetMin > budgetMax)) fail(path, "The lowest amount can't be more than the highest.");
  const rsvpDeadline = fromIstInput(fd.get("rsvpDeadline"));
  if (rsvpDeadline && common.exchangeAt && rsvpDeadline > common.exchangeAt) fail(path, "Replies need to close before the gift exchange.");
  const avoid = Number(fd.get("avoidEventId"));
  return {
    ...common,
    budgetMin, budgetMax, rsvpDeadline,
    ruleDepartment: isRuleMode(fd.get("ruleDepartment")) ? String(fd.get("ruleDepartment")) : "off",
    ruleManager: isRuleMode(fd.get("ruleManager")) ? String(fd.get("ruleManager")) : "off",
    ruleMutual: isRuleMode(fd.get("ruleMutual")) ? String(fd.get("ruleMutual")) : "off",
    avoidEventId: Number.isInteger(avoid) && avoid > 0 ? avoid : null,
    showDepartment: fd.get("showDepartment") === "on",
    simpleMode: fd.get("simpleMode") === "on",
  };
}

export async function createEvent(fd: FormData) {
  const s = await requirePermission("santa");
  const values = eventFields(fd, "/secret-santa/new", false);
  if (!("budgetMax" in values)) fail("/secret-santa/new", "Enter a budget.");
  const [e] = await db.insert(E).values({ ...values, createdBy: s.userId }).returning({ id: E.id });
  await audit("create", "santa_event", e.id, `Created Secret Santa "${values.name}"`);
  done(page(e.id), "Event created. Next, add the people you want to invite.");
}

export async function updateEvent(id: number, fd: FormData) {
  await requirePermission("santa");
  const e = await loadEvent(id);
  const locked = e.status !== "open";
  const values = eventFields(fd, `${page(id)}/edit`, locked);
  if ("avoidEventId" in values && values.avoidEventId === id) values.avoidEventId = null;
  await db.update(E).set(values).where(eq(E.id, id));
  await audit("update", "santa_event", id, `Edited Secret Santa "${values.name}"`);
  done(page(id), "Saved");
}

/** Adds employees by hand-picked ids, or everyone active, or a whole office or department. */
export async function addPeople(id: number, fd: FormData) {
  await requirePermission("santa");
  const e = await loadEvent(id);
  if (e.status === "closed" || e.status === "cancelled") fail(page(id), "This event has ended.");
  const who = String(fd.get("who") ?? "picked");
  const picked = fd.getAll("employeeId").map(Number).filter(Number.isInteger);
  let where = eq(employees.status, "active");
  if (who.startsWith("office:")) where = and(where, eq(employees.officeId, Number(who.slice(7))))!;
  else if (who.startsWith("dept:")) where = and(where, eq(employees.department, who.slice(5)))!;
  else if (who !== "all") {
    if (!picked.length) fail(page(id), "Tick at least one person to add.");
    where = and(where, inArray(employees.id, picked))!;
  }
  const rows = await db.select({ id: employees.id, name: employees.name, department: employees.department }).from(employees).where(where);
  if (!rows.length) fail(page(id), "Nobody matched.");
  const added = await db.insert(P)
    .values(rows.map((r) => ({ eventId: id, employeeId: r.id, name: r.name, department: r.department, linkKey: newLinkKey(), rsvp: e.simpleMode ? "joined" : "pending" })))
    .onConflictDoNothing().returning({ id: P.id });
  await audit("update", "santa_event", id, `Added ${added.length} people to Secret Santa`);
  const skipped = rows.length - added.length;
  done(page(id), `Added ${added.length} ${added.length === 1 ? "person" : "people"}${skipped ? ` (${skipped} already on the list)` : ""}. Send them their links below.`);
}

/** Marks that HR sent this person their link (called when HR taps WhatsApp, Email or Copy). */
export async function markSent(id: number, pid: number) {
  await requirePermission("santa");
  await db.update(P).set({ linkSentAt: new Date() }).where(and(eq(P.id, pid), eq(P.eventId, id)));
  revalidatePath(page(id));
}

export async function newLink(id: number, pid: number) {
  await requirePermission("santa");
  await db.update(P).set({ linkKey: newLinkKey(), linkSentAt: null, claimedAt: null, pinHash: null, pinFails: 0, claimEmail: null })
    .where(and(eq(P.id, pid), eq(P.eventId, id)));
  await audit("update", "santa_participant", pid, "Reset a Secret Santa link and PIN (old link stops working)");
  done(page(id), "Reset done. Their old personal link stops working and their name is free to pick again on the group link (before the draw). After the draw, send them their new personal link.");
}

/** Before the draw: take them off the list. After: take them out of the draw safely. */
export async function removePerson(id: number, pid: number, fd: FormData) {
  await requirePermission("santa");
  const e = await loadEvent(id);
  const p = await db.query.santaParticipants.findFirst({ where: and(eq(P.id, pid), eq(P.eventId, id)) });
  if (!p) fail(page(id), "Person not found.");
  const links = await liveLinks(id);
  const inDraw = links.some((l) => l.giver === pid);
  if (!inDraw) {
    if (e.status === "open") await db.delete(P).where(eq(P.id, pid));
    else await db.update(P).set({ rsvp: "removed" }).where(eq(P.id, pid));
    await audit("update", "santa_event", id, `Removed ${p.name} from Secret Santa`);
    done(page(id), `${p.name} removed.`);
  }
  const people = await drawPeople(id, links.map((l) => l.giver));
  const plan = planRemove(links, pid, await drawInputFor(e, people), fd.get("force") === "on");
  if (!plan.ok) fail(page(id), plan.message);
  await applyPlan(id, plan.remove, plan.add);
  await db.update(P).set({ rsvp: "removed" }).where(eq(P.id, pid));
  await audit("update", "santa_event", id, `Took ${p.name} out of the Secret Santa draw`);
  done(page(id), `${p.name} is out of the draw. ${plan.note} They'll see it when they open their link; let them know.`);
}

/** After the draw: fit someone who joined late into the existing draw. */
export async function addLateJoiner(id: number, pid: number) {
  await requirePermission("santa");
  const e = await loadEvent(id);
  if (e.status !== "drawn") fail(page(id), "Names aren't drawn yet; they'll be in the draw automatically.");
  const p = await db.query.santaParticipants.findFirst({ where: and(eq(P.id, pid), eq(P.eventId, id)) });
  if (!p || p.rsvp === "removed") fail(page(id), "Person not found.");
  if (p.rsvp !== "joined" && !e.simpleMode) fail(page(id), "They need to say yes on their link first.");
  if (p.rsvp !== "joined") await db.update(P).set({ rsvp: "joined" }).where(eq(P.id, pid));
  const links = await liveLinks(id);
  if (links.some((l) => l.giver === pid)) fail(page(id), `${p.name} is already in the draw.`);
  const people = await drawPeople(id, [...links.map((l) => l.giver), pid]);
  const x = people.find((q) => q.id === pid)!;
  const plan = planAdd(links, x, await drawInputFor(e, people.filter((q) => q.id !== pid)));
  if (!plan.ok) fail(page(id), plan.message);
  await applyPlan(id, plan.remove, plan.add);
  await audit("update", "santa_event", id, `Added ${p.name} to the Secret Santa draw late`);
  done(page(id), `${p.name} is in the draw. ${plan.note} Send them their link.`);
}

/** Swaps pairings in one go. Santas who get a new person are flagged so their link says so. */
async function applyPlan(id: number, remove: Array<[number, number]>, add: Array<[number, number]>) {
  await db.transaction(async (tx) => {
    const [locked] = await tx.select().from(E).where(eq(E.id, id)).for("update");
    if (locked?.status !== "drawn") throw new Error("event not drawn");
    const old = new Map<number, typeof A.$inferSelect>();
    for (const [g, r] of remove) {
      const [row] = await tx.update(A).set({ active: false })
        .where(and(eq(A.eventId, id), eq(A.active, true), eq(A.giverId, g), eq(A.recipientId, r))).returning();
      if (!row) throw new Error("draw changed meanwhile");
      old.set(g, row);
    }
    for (const [g, r] of add) {
      const before = old.get(g);
      // Receipt follows the recipient; a Santa with a new person starts again.
      const recvRow = [...old.values()].find((o) => o.recipientId === r);
      await tx.insert(A).values({ eventId: id, giverId: g, recipientId: r, changedAt: before ? new Date() : null, receivedAt: recvRow?.receivedAt ?? null });
    }
  });
}

export async function addExclusion(id: number, fd: FormData) {
  await requirePermission("santa");
  const e = await loadEvent(id);
  if (e.status !== "open") fail(page(id), "Keep-apart pairs can only change before the draw.");
  const a = Number(fd.get("fromId")), b = Number(fd.get("toId"));
  if (!a || !b || a === b) fail(page(id), "Pick two different people.");
  const both = fd.get("bothWays") !== "one";
  const ok = await db.select({ id: P.id }).from(P).where(and(eq(P.eventId, id), inArray(P.id, [a, b])));
  if (ok.length !== 2) fail(page(id), "Pick two people from this event.");
  await db.insert(X).values({ eventId: id, fromId: a, toId: b, bothWays: both });
  done(page(id), "Keep-apart pair added.");
}

export async function removeExclusion(id: number, xid: number) {
  await requirePermission("santa");
  const e = await loadEvent(id);
  if (e.status !== "open") fail(page(id), "Keep-apart pairs can only change before the draw.");
  await db.delete(X).where(and(eq(X.id, xid), eq(X.eventId, id)));
  done(page(id), "Keep-apart pair removed.");
}

export async function drawNames(id: number) {
  await requirePermission("santa");
  const e = await loadEvent(id);
  // Simple mode: everyone on the list is in. Nobody has to reply first.
  if (e.simpleMode && e.status === "open") await db.update(P).set({ rsvp: "joined" }).where(and(eq(P.eventId, id), eq(P.rsvp, "pending")));
  const r = await runDraw(id);
  if (!r.ok) fail(page(id), [r.message, ...r.stuck.slice(0, 5)].join(" · "));
  await audit("update", "santa_event", id, `Drew Secret Santa names for ${r.count} people (pairings not recorded here)`);
  done(page(id), `Names drawn for ${r.count} people. ${r.summary} ${e.simpleMode ? "Now post the group link in WhatsApp." : "Now tell everyone their gift tag is ready."}`);
}

/** Undo the draw before anyone has bought a gift. Names people saw can't be unseen. */
export async function resetDraw(id: number, fd: FormData) {
  await requirePermission("santa");
  const e = await loadEvent(id);
  if (e.status !== "drawn") fail(page(id), "Names aren't drawn.");
  if (String(fd.get("confirm") ?? "").trim().toLowerCase() !== e.name.trim().toLowerCase()) fail(page(id), "Type the event name exactly to reset the draw.");
  const [busy] = await db.select({ n: sql<number>`count(*)::int` }).from(A)
    .where(and(eq(A.eventId, id), eq(A.active, true), sql`(${A.giftStatus} <> 'none' or ${A.receivedAt} is not null)`));
  if (busy.n > 0) fail(page(id), "Someone has already bought or handed over a gift, so the draw can't be reset. Take people out or add them one at a time instead.");
  await db.transaction(async (tx) => {
    await tx.update(A).set({ active: false }).where(eq(A.eventId, id));
    await tx.update(E).set({ status: "open", drawnAt: null, drawSummary: null, updatedAt: new Date() }).where(eq(E.id, id));
  });
  await audit("update", "santa_event", id, `Reset the Secret Santa draw for "${e.name}"`);
  done(page(id), "Draw reset. Everyone's card is closed again. Draw again when ready.");
}

export async function setEventStatus(id: number, status: "closed" | "cancelled" | "open" | "drawn") {
  await requirePermission("santa");
  const e = await loadEvent(id);
  let next = status;
  if (status === "open" || status === "drawn") {
    // Reopen a closed event: back to drawn if names were drawn.
    const [n] = await db.select({ n: sql<number>`count(*)::int` }).from(A).where(and(eq(A.eventId, id), eq(A.active, true)));
    next = n.n > 0 ? "drawn" : "open";
  }
  await db.update(E).set({ status: next, updatedAt: new Date() }).where(eq(E.id, id));
  await audit("update", "santa_event", id, `Secret Santa "${e.name}" is now ${next}`);
  done(page(id), { closed: "Event finished. Links now show a thank-you note.", cancelled: "Event cancelled. Links now say so.", open: "Event reopened.", drawn: "Event reopened." }[next]);
}

export async function deleteEvent(id: number, fd: FormData) {
  await requirePermission("santa");
  const e = await loadEvent(id);
  if (String(fd.get("confirm") ?? "").trim().toLowerCase() !== e.name.trim().toLowerCase()) fail(page(id), "Type the event name exactly to delete it.");
  await db.update(E).set({ avoidEventId: null }).where(and(eq(E.avoidEventId, id), ne(E.id, id)));
  await db.delete(E).where(eq(E.id, id));
  await audit("delete", "santa_event", id, `Deleted Secret Santa "${e.name}" with its replies, wishlists and draw`);
  done("/secret-santa", "Event and all its data deleted.");
}
