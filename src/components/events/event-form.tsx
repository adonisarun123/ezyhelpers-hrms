"use client";
import { useRef, useState, useTransition } from "react";
import { PlusIcon, XIcon } from "@/components/icons";
import { Flash } from "@/components/flash";
import { CHOICE_PRESETS, MAX_CHOICES } from "@/lib/events/rules";

export type EventFormValues = {
  title: string; details: string; place: string; startsAt: string; endsAt: string; repliesCloseAt: string;
  officeId: number | null; choices: Array<{ id: string; label: string }>; allowMultiple: boolean; commentPrompt: string | null;
};

export function EventForm({ action, event, offices }: {
  action: (fd: FormData) => Promise<{ error: string }>;
  event?: EventFormValues;
  offices: Array<{ id: number; name: string }>;
}) {
  const counter = useRef(100);
  const rowsFrom = (list: Array<{ id: string; label: string }>) => list.map((c) => ({ ...c, key: counter.current++ }));
  const [rows, setRows] = useState(() => (event?.choices ?? CHOICE_PRESETS[0].labels.map((label) => ({ id: "", label }))).map((c, i) => ({ ...c, key: i })));
  const [ask, setAsk] = useState(event ? event.commentPrompt != null : true);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  // onSubmit (not the form's action) so a failed save keeps everything HR typed.
  const submit = (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const fd = new FormData(ev.currentTarget);
    setError(undefined);
    start(async () => {
      const r = await action(fd);
      if (r?.error) { setError(r.error); window.scrollTo({ top: 0, behavior: "smooth" }); }
    });
  };

  return (
    <form onSubmit={submit} onChange={() => setError(undefined)} className="space-y-6">
      <Flash error={error} />
      <section className="card space-y-4 p-5">
        <h2 className="font-semibold text-slate-900">The event</h2>
        <div><label className="label" htmlFor="title">Event name *</label>
          <input id="title" name="title" className="input" required maxLength={120} placeholder="e.g. New Year team lunch" defaultValue={event?.title} /></div>
        <div><label className="label" htmlFor="details">Details</label>
          <textarea id="details" name="details" rows={5} className="input" maxLength={4000} placeholder="What's happening, what to bring, who to contact" defaultValue={event?.details} /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="startsAt">Starts (India time)</label>
            <input id="startsAt" name="startsAt" type="datetime-local" className="input" defaultValue={event?.startsAt} />
            <p className="mt-1 text-xs text-slate-500">Leave empty if the date isn&apos;t fixed yet.</p></div>
          <div><label className="label" htmlFor="endsAt">Ends</label>
            <input id="endsAt" name="endsAt" type="datetime-local" className="input" defaultValue={event?.endsAt} /></div>
          <div><label className="label" htmlFor="place">Place or meeting link</label>
            <input id="place" name="place" className="input" maxLength={300} defaultValue={event?.place} /></div>
          <div><label className="label" htmlFor="officeId">Who is it for?</label>
            <select id="officeId" name="officeId" className="input" defaultValue={event?.officeId ?? ""}>
              <option value="">Everyone</option>
              {offices.map((o) => <option key={o.id} value={o.id}>{o.name} office only</option>)}
            </select></div>
        </div>
      </section>

      <section className="card space-y-4 p-5">
        <div>
          <h2 className="font-semibold text-slate-900">What people can answer</h2>
          <p className="text-sm text-slate-500">These are the buttons on the link. Write them the way your team talks.</p>
        </div>
        {!event && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-slate-500">Start from:</span>
            {CHOICE_PRESETS.map((p) => (
              <button key={p.name} type="button" className="rounded-full border border-slate-300 bg-white px-3 py-1 text-sm hover:border-brand-400 hover:bg-brand-50"
                onClick={() => setRows(rowsFrom(p.labels.map((label) => ({ id: "", label }))))}>{p.name}</button>
            ))}
          </div>
        )}
        <ul className="space-y-2">
          {rows.map((r, i) => (
            <li key={r.key} className="flex gap-2">
              <input type="hidden" name="choice_id" value={r.id} />
              <input name="choice_label" aria-label={`Answer ${i + 1}`} className="input" maxLength={80} defaultValue={r.label} />
              <button type="button" aria-label={`Remove answer ${i + 1}`} disabled={rows.length === 1} onClick={() => setRows(rows.filter((x) => x.key !== r.key))}
                className="rounded-lg px-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"><XIcon className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
        {rows.length < MAX_CHOICES && (
          <button type="button" className="btn-secondary" onClick={() => setRows([...rows, ...rowsFrom([{ id: "", label: "" }])])}><PlusIcon className="h-4 w-4" /> Add an answer</button>
        )}
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="allowMultiple" defaultChecked={event?.allowMultiple} className="mt-0.5 accent-brand-600" />
          <span><span className="font-medium text-slate-900">People can pick more than one</span>
            <span className="block text-slate-500">Useful for choosing games or activities.</span></span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="askComment" checked={ask} onChange={(e) => setAsk(e.target.checked)} className="mt-0.5 accent-brand-600" />
          <span><span className="font-medium text-slate-900">Add a box for a written note</span>
            <span className="block text-slate-500">Always optional for the person replying.</span></span>
        </label>
        {ask && (
          <div><label className="label" htmlFor="commentPrompt">Question above the box</label>
            <input id="commentPrompt" name="commentPrompt" className="input" maxLength={200} defaultValue={event?.commentPrompt ?? "Anything else you'd like to add?"} /></div>
        )}
        <div className="max-w-sm"><label className="label" htmlFor="repliesCloseAt">Last date to reply (India time)</label>
          <input id="repliesCloseAt" name="repliesCloseAt" type="datetime-local" className="input" defaultValue={event?.repliesCloseAt} />
          <p className="mt-1 text-xs text-slate-500">If empty, replies close when the event starts.</p></div>
      </section>
      <button type="submit" className="btn" disabled={pending}>{pending ? "Saving…" : event ? "Save changes" : "Create event"}</button>
    </form>
  );
}
