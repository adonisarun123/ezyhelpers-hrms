/** Pure helpers for hiring tasks. Dates are IST calendar days as YYYY-MM-DD. */

export type TaskBucket = "overdue" | "today" | "upcoming" | "someday" | "done";

export function bucket(t: { dueDate: string | null; doneAt: Date | null }, today: string): TaskBucket {
  if (t.doneAt) return "done";
  if (!t.dueDate) return "someday";
  if (t.dueDate < today) return "overdue";
  if (t.dueDate === today) return "today";
  return "upcoming";
}

export const BUCKET_LABEL: Record<TaskBucket, string> = {
  overdue: "Overdue", today: "Due today", upcoming: "Coming up", someday: "No due date", done: "Done",
};

/** Quick picks offered when adding a task. */
export const TASK_PRESETS = [
  "Call candidate to confirm interview",
  "Collect joining documents",
  "Get feedback from panel",
  "Send offer letter",
  "Check references",
];
