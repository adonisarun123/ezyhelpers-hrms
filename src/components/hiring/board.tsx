"use client";
import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { moveCard } from "@/app/(app)/hiring/actions";
import { StarsDisplay } from "./stars";

export type BoardStage = { id: number; name: string; kind: "active" | "hired" | "rejected" };
export type BoardCard = {
  appId: number; candidateId: number; stageId: number; name: string; subtitle: string;
  source: string | null; rating: number | null; days: number; nextInterview: string | null;
};

const COLORS: Record<BoardStage["kind"], string> = {
  active: "bg-slate-100 text-slate-700",
  hired: "bg-emerald-100 text-emerald-800",
  rejected: "bg-red-50 text-red-700",
};

export function Board({ stages, cards, moveTo }: { stages: BoardStage[]; cards: BoardCard[]; moveTo?: BoardStage[] }) {
  const options = moveTo ?? stages;
  const [items, setItems] = useOptimistic(cards, (cur, m: { appId: number; stageId: number }) =>
    cur.map((c) => (c.appId === m.appId ? { ...c, stageId: m.stageId, days: 0 } : c)));
  const [, start] = useTransition();
  const [over, setOver] = useState<number | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);

  const move = (appId: number, stageId: number) => {
    const card = items.find((c) => c.appId === appId);
    if (!card || card.stageId === stageId) return;
    const stage = options.find((s) => s.id === stageId);
    let reason: string | undefined;
    if (stage?.kind === "rejected") {
      const r = window.prompt(`Reason for rejecting ${card.name}? (optional)`);
      if (r === null) return;
      reason = r || undefined;
    }
    start(async () => {
      setItems({ appId, stageId });
      await moveCard(appId, stageId, reason);
    });
  };

  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:mx-0 sm:px-0">
      <div className="flex min-w-max gap-3">
        {stages.map((s) => {
          const list = items.filter((c) => c.stageId === s.id);
          return (
            <section key={s.id}
              onDragOver={(e) => { e.preventDefault(); setOver(s.id); }}
              onDragLeave={() => setOver((o) => (o === s.id ? null : o))}
              onDrop={(e) => { e.preventDefault(); setOver(null); const id = Number(e.dataTransfer.getData("text/plain")); if (id) move(id, s.id); }}
              className={`flex w-64 shrink-0 flex-col rounded-xl border p-2 transition-colors ${over === s.id ? "border-brand-500 bg-brand-50" : "border-slate-200 bg-slate-50"}`}
              aria-label={s.name}>
              <header className="mb-2 flex items-center justify-between px-1">
                <span className={`badge ${COLORS[s.kind]}`}>{s.name}</span>
                <span className="text-xs font-medium text-slate-500">{list.length}</span>
              </header>
              <div className="flex min-h-24 flex-col gap-2">
                {list.map((c) => (
                  <article key={c.appId} draggable
                    onDragStart={(e) => { e.dataTransfer.setData("text/plain", String(c.appId)); setDragging(c.appId); }}
                    onDragEnd={() => setDragging(null)}
                    className={`card cursor-grab p-3 active:cursor-grabbing ${dragging === c.appId ? "opacity-50" : ""}`}>
                    <Link href={`/hiring/candidates/${c.candidateId}`} className="block font-medium text-slate-900 hover:text-brand-700">{c.name}</Link>
                    {c.subtitle && <p className="mt-0.5 truncate text-xs text-slate-500">{c.subtitle}</p>}
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                      {c.source && <span className="badge bg-sky-50 text-sky-700">{c.source}</span>}
                      <span className="text-slate-400">{c.days === 0 ? "today" : `${c.days}d here`}</span>
                    </div>
                    {c.nextInterview && <p className="mt-1.5 text-xs text-violet-700">Interview {c.nextInterview}</p>}
                    {c.rating ? <div className="mt-1"><StarsDisplay value={c.rating} /></div> : null}
                    <label className="mt-2 block">
                      <span className="sr-only">Move to stage</span>
                      <select className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-600"
                        value={c.stageId} onChange={(e) => move(c.appId, Number(e.target.value))}>
                        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                      </select>
                    </label>
                  </article>
                ))}
                {list.length === 0 && <p className="px-1 py-6 text-center text-xs text-slate-400">Drag candidates here</p>}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
