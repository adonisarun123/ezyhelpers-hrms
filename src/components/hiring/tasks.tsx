import Link from "next/link";
import type { HiringTask } from "@/db/schema";
import { addTask, deleteTask, setTaskDone } from "@/app/(app)/hiring/more-actions";
import { BUCKET_LABEL, TASK_PRESETS, bucket, type TaskBucket } from "@/lib/hiring/tasks";
import { todayIst } from "@/lib/dates";
import { SubmitButton } from "../submit-button";

export type TaskRow = HiringTask & { assignee?: string | null; candidate?: string | null };

const BADGE: Record<TaskBucket, string> = {
  overdue: "bg-red-50 text-red-700", today: "bg-amber-50 text-amber-800", upcoming: "bg-sky-50 text-sky-700",
  someday: "bg-slate-100 text-slate-600", done: "bg-emerald-50 text-emerald-700",
};
const due = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

/** A list of tasks with tick / reopen / delete. `canManage` is false for managers (they can only tick their own). */
export function TaskList({ tasks, back, canManage = true, showCandidate = true }: {
  tasks: TaskRow[]; back: string; canManage?: boolean; showCandidate?: boolean;
}) {
  const today = todayIst();
  if (!tasks.length) return <p className="text-sm text-slate-500">No tasks.</p>;
  return (
    <ul className="divide-y divide-slate-100">
      {tasks.map((t) => {
        const b = bucket(t, today);
        return (
          <li key={t.id} className="flex flex-wrap items-start gap-3 py-2.5">
            <form action={setTaskDone.bind(null, t.id, !t.doneAt, back)}>
              <SubmitButton className={`mt-0.5 flex h-5 w-5 items-center justify-center rounded border text-xs ${t.doneAt ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300 bg-white hover:border-brand-600"}`}>
                <span className="sr-only">{t.doneAt ? "Mark not done" : "Mark done"}</span>{t.doneAt ? "✓" : ""}
              </SubmitButton>
            </form>
            <div className="min-w-0 flex-1">
              <div className={`text-sm ${t.doneAt ? "text-slate-400 line-through" : "text-slate-900"}`}>{t.title}</div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className={`badge ${BADGE[b]}`}>{b === "someday" || b === "done" ? BUCKET_LABEL[b] : `${BUCKET_LABEL[b]}${t.dueDate ? ` · ${due(t.dueDate)}` : ""}`}</span>
                {t.assignee && <span>For {t.assignee}</span>}
                {showCandidate && t.candidate && t.candidateId && (canManage
                  ? <Link href={`/hiring/candidates/${t.candidateId}`} className="text-brand-700 hover:underline">{t.candidate}</Link>
                  : <span>{t.candidate}</span>)}
                {t.notes && <span className="text-slate-600">{t.notes}</span>}
              </div>
            </div>
            {canManage && (
              <form action={deleteTask.bind(null, t.id, back)}>
                <SubmitButton className="text-xs text-slate-400 hover:text-red-700" confirm="Delete this task?">Delete</SubmitButton>
              </form>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Add-a-task form. With `candidateId` the task is linked to that candidate. */
export function TaskForm({ back, people, candidateId, me }: {
  back: string; people: { id: number; label: string }[]; candidateId?: number; me: number;
}) {
  return (
    <form action={addTask} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
      <input type="hidden" name="back" value={back} />
      {candidateId && <input type="hidden" name="candidateId" value={candidateId} />}
      <input name="title" className="input sm:col-span-3" list="task-presets" placeholder="What needs doing? e.g. Call to confirm interview" aria-label="Task" required maxLength={200} />
      <datalist id="task-presets">{TASK_PRESETS.map((p) => <option key={p} value={p} />)}</datalist>
      <input name="dueDate" type="date" className="input" aria-label="Due date" />
      <select name="assignee" className="input" defaultValue={people.some((p) => p.id === me) ? me : ""} aria-label="Who">
        <option value="">Anyone</option>
        {people.map((p) => <option key={p.id} value={p.id}>{p.id === me ? `${p.label} (me)` : p.label}</option>)}
      </select>
      <SubmitButton className="btn-secondary">Add task</SubmitButton>
    </form>
  );
}
