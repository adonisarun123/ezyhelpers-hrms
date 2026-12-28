"use client";
import { useState, useTransition } from "react";
import type { ReplyInput } from "@/app/e/actions";

const OTHER = "other";
const field = "w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base outline-none focus:border-brand-600 focus:ring-3 focus:ring-brand-100";

/** Name, answer and note on the shared link. Sized for phones: large targets and 16px inputs. */
export function ReplyForm({ send, choices, multiple, prompt, people, fixed, initial }: {
  send: (input: ReplyInput) => Promise<{ error: string }>;
  choices: Array<{ id: string; label: string }>;
  multiple: boolean;
  prompt: string | null;
  people: Array<{ id: number; name: string; replied: boolean }>;
  /** Set when we already know who this is: signed in, or changing a reply. */
  fixed?: { who: ReplyInput["who"]; name: string };
  initial?: { choices: string[]; comment: string };
}) {
  const [who, setWho] = useState("");
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>(initial?.choices ?? []);
  const [comment, setComment] = useState(initial?.comment ?? "");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  const toggle = (id: string) => setPicked(multiple ? (picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]) : [id]);
  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!fixed && !who) return setError("Please pick your name.");
    if (!picked.length) return setError("Please pick an answer.");
    setError(undefined);
    start(async () => {
      const r = await send({ who: fixed?.who ?? (who === OTHER ? { name } : { employee: Number(who) }), choices: picked, comment });
      if (r?.error) setError(r.error);
    });
  };

  return (
    <form onSubmit={submit} onChange={() => setError(undefined)} className="space-y-6">
      {fixed ? (
        <p className="text-slate-600">Replying as <span className="font-semibold text-slate-900">{fixed.name}</span></p>
      ) : (
        <div className="space-y-3">
          <div>
            <label htmlFor="who" className="mb-2 block font-semibold text-slate-900">Your name</label>
            <select id="who" value={who} onChange={(e) => setWho(e.target.value)} className={field}>
              <option value="" disabled>Pick your name</option>
              {people.map((p) => <option key={p.id} value={p.id} disabled={p.replied}>{p.name}{p.replied ? " (already replied)" : ""}</option>)}
              <option value={OTHER}>My name isn&apos;t here</option>
            </select>
          </div>
          {who === OTHER && (
            <div>
              <label htmlFor="name" className="mb-2 block text-sm font-medium text-slate-700">Type your full name</label>
              <input id="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" className={field} autoFocus />
            </div>
          )}
        </div>
      )}
      <fieldset>
        <legend className="mb-2 font-semibold text-slate-900">Your answer{multiple && <span className="font-normal text-slate-500"> (pick any that apply)</span>}</legend>
        <div className="space-y-2">
          {choices.map((c) => (
            <label key={c.id} className="flex min-h-13 cursor-pointer items-center gap-3 rounded-xl border border-slate-300 bg-white px-4 py-3 text-base transition hover:border-brand-400 has-checked:border-brand-600 has-checked:bg-brand-50 has-checked:font-medium has-focus-visible:ring-3 has-focus-visible:ring-brand-200">
              <input type={multiple ? "checkbox" : "radio"} name="choice" checked={picked.includes(c.id)} onChange={() => toggle(c.id)} className="h-5 w-5 shrink-0 accent-brand-600" />
              {c.label}
            </label>
          ))}
        </div>
      </fieldset>
      {prompt && (
        <div>
          <label htmlFor="comment" className="mb-2 block font-semibold text-slate-900">{prompt} <span className="font-normal text-slate-500">(optional)</span></label>
          <textarea id="comment" value={comment} onChange={(e) => setComment(e.target.value)} rows={3} maxLength={1000} className={field} />
        </div>
      )}
      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-red-800">{error}</p>}
      <button type="submit" disabled={pending} className="btn min-h-13 w-full rounded-xl text-base">{pending ? "Sending…" : initial ? "Save my reply" : "Send my reply"}</button>
      <p className="text-center text-sm text-slate-500">Only HR sees your reply.</p>
    </form>
  );
}
