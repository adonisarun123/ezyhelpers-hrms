import Link from "next/link";
import { eq } from "drizzle-orm";
import { schema } from "@/db";
import { Flash } from "@/components/flash";
import { PageHeader } from "@/components/page-header";
import { TaskForm, TaskList } from "@/components/hiring/tasks";
import { requirePermission } from "@/lib/auth";
import { panelOptions } from "@/lib/hiring/panel";
import { loadTasks } from "@/lib/hiring/task-queries";
import { bucket } from "@/lib/hiring/tasks";
import { todayIst } from "@/lib/dates";
import { one } from "../fmt";

export default async function Tasks({ searchParams }: PageProps<"/hiring/tasks">) {
  const s = await requirePermission("hiring");
  const sp = await searchParams;
  const mine = one(sp.who) === "me";
  const where = mine ? eq(schema.hiringTasks.assigneeUserId, s.userId) : undefined;
  const [open, done, people] = await Promise.all([loadTasks({ where }), loadTasks({ where, done: true, limit: 30 }), panelOptions()]);
  const today = todayIst();
  const overdue = open.filter((t) => bucket(t, today) === "overdue").length;
  const back = `/hiring/tasks${mine ? "?who=me" : ""}`;
  const tab = (href: string, label: string, on: boolean) => (
    <Link href={href} className={`rounded-md px-3 py-1.5 ${on ? "bg-brand-50 font-medium text-brand-700" : "text-slate-500"}`}>{label}</Link>
  );
  return (
    <div>
      <PageHeader title="Tasks" subtitle={`${open.length} open${overdue ? `, ${overdue} overdue` : ""}`}
        actions={<div className="flex gap-1 text-sm">{tab("/hiring/tasks", "Everyone", !mine)}{tab("/hiring/tasks?who=me", "Mine", mine)}</div>} />
      <Flash error={sp.error} ok={sp.ok} />
      <section className="card mb-6 p-5">
        <h2 className="mb-3 font-semibold">Add a task</h2>
        <TaskForm back={back} people={people} me={s.userId} />
        <p className="mt-2 text-xs text-slate-500">To link a task to a candidate, add it from the candidate&apos;s page.</p>
      </section>
      <section className="card mb-6 p-5">
        <h2 className="mb-2 font-semibold">To do</h2>
        <TaskList tasks={open} back={back} />
      </section>
      {done.length > 0 && (
        <details className="card p-5">
          <summary className="cursor-pointer font-semibold">Recently done ({done.length})</summary>
          <div className="mt-2"><TaskList tasks={done} back={back} /></div>
        </details>
      )}
    </div>
  );
}
