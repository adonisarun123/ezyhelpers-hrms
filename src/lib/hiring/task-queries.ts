import "server-only";
import { and, asc, desc, eq, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import type { TaskRow } from "@/components/hiring/tasks";

const { hiringTasks, users, candidates } = schema;

/** Tasks with the assignee's and candidate's names. Open ones by due date (no date last), done ones newest first. */
export async function loadTasks(opts: { where?: SQL; done?: boolean; limit?: number } = {}): Promise<TaskRow[]> {
  const rows = await db.select({ t: hiringTasks, aName: users.name, aEmail: users.email, candidate: candidates.name })
    .from(hiringTasks)
    .leftJoin(users, eq(hiringTasks.assigneeUserId, users.id))
    .leftJoin(candidates, eq(hiringTasks.candidateId, candidates.id))
    .where(and(opts.done ? isNotNull(hiringTasks.doneAt) : isNull(hiringTasks.doneAt), opts.where))
    .orderBy(...(opts.done ? [desc(hiringTasks.doneAt)] : [sql`${hiringTasks.dueDate} asc nulls last`, asc(hiringTasks.id)]))
    .limit(opts.limit ?? 200);
  return rows.map((r) => ({ ...r.t, assignee: r.aName || r.aEmail, candidate: r.candidate }));
}
