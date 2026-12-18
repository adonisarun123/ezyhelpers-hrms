import type { SantaEvent } from "@/db/schema";
import { SubmitButton } from "@/components/submit-button";
import { RULE_MODES, type RuleMode } from "@/lib/santa/draw";
import { FORMATS, RULE_LABELS, toIstInput } from "@/lib/santa/text";

const RULES: Array<{ key: "ruleDepartment" | "ruleManager" | "ruleMutual"; title: string; help: string }> = [
  { key: "ruleDepartment", title: "Give to someone from another department", help: "Mixes teams. With Must, the draw stops if one department is too big to mix fully." },
  { key: "ruleManager", title: "Managers and their direct reports don't get each other", help: "Uses the reporting manager on each employee's profile." },
  { key: "ruleMutual", title: "Nobody gives back to their own Santa", help: "Stops A→B and B→A, which makes Santas easy to guess." },
];

export function EventForm({ action, event, locked, pastEvents }: {
  action: (fd: FormData) => Promise<void>;
  event?: SantaEvent;
  /** After the draw, only the place, time and note can change. */
  locked?: boolean;
  pastEvents: Array<{ id: number; name: string }>;
}) {
  const v = event;
  return (
    <form action={action} className="space-y-6">
      <section className="card space-y-4 p-5">
        <h2 className="font-semibold text-slate-900">The exchange</h2>
        <div><label className="label" htmlFor="name">Event name *</label>
          <input id="name" name="name" className="input" required maxLength={120} defaultValue={v?.name ?? `Secret Santa ${new Date().getFullYear()}`} /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="budgetMin">Lowest spend (₹)</label>
            <input id="budgetMin" name="budgetMin" className="input" inputMode="numeric" disabled={locked} defaultValue={v?.budgetMin ?? 500} /></div>
          <div><label className="label" htmlFor="budgetMax">Highest spend (₹) *</label>
            <input id="budgetMax" name="budgetMax" className="input" inputMode="numeric" required={!locked} disabled={locked} defaultValue={v?.budgetMax ?? 1000} /></div>
          <div><label className="label" htmlFor="rsvpDeadline">Replies close (India time)</label>
            <input id="rsvpDeadline" name="rsvpDeadline" type="datetime-local" className="input" disabled={locked} defaultValue={toIstInput(v?.rsvpDeadline)} />
            <p className="mt-1 text-xs text-slate-500">After this, links stop taking yes or no. You draw names when you&apos;re ready.</p></div>
          <div><label className="label" htmlFor="exchangeAt">Gift exchange (India time)</label>
            <input id="exchangeAt" name="exchangeAt" type="datetime-local" className="input" defaultValue={toIstInput(v?.exchangeAt)} /></div>
          <div><label className="label" htmlFor="format">Where gifts are exchanged</label>
            <select id="format" name="format" className="input" defaultValue={v?.format ?? "office"}>
              {Object.entries(FORMATS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select></div>
          <div><label className="label" htmlFor="place">Place or meeting link</label>
            <input id="place" name="place" className="input" maxLength={200} placeholder="e.g. Pantry, 3rd floor" defaultValue={v?.place ?? ""} /></div>
        </div>
        <div><label className="label" htmlFor="instructions">Note for everyone</label>
          <textarea id="instructions" name="instructions" rows={3} className="input" maxLength={2000} placeholder="e.g. Wrap your gift and write the person's name on it. Bring it to the party by 4 pm."
            defaultValue={v?.instructions ?? ""} /></div>
      </section>

      <section className="card space-y-4 p-5">
        <div>
          <h2 className="font-semibold text-slate-900">Draw rules</h2>
          <p className="text-sm text-slate-500">{locked ? "Rules are fixed once names are drawn. Reset the draw to change them." : "Must is never broken: the draw stops and tells you why. Try to is met where possible."}</p>
        </div>
        {RULES.map((r) => {
          const current = (v?.[r.key] ?? (r.key === "ruleManager" ? "off" : "prefer")) as RuleMode;
          return (
            <fieldset key={r.key} disabled={locked} className="rounded-lg border border-slate-200 p-3">
              <legend className="px-1 text-sm font-medium text-slate-900">{r.title}</legend>
              <p className="mb-2 text-xs text-slate-500">{r.help}</p>
              <div className="flex flex-wrap gap-2">
                {RULE_MODES.map((m) => (
                  <label key={m} className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-sm has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50">
                    <input type="radio" name={r.key} value={m} defaultChecked={current === m} className="accent-brand-600" /> {RULE_LABELS[m]}
                  </label>
                ))}
              </div>
            </fieldset>
          );
        })}
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="avoidEventId">Avoid repeating pairs from</label>
            <select id="avoidEventId" name="avoidEventId" className="input" disabled={locked} defaultValue={v?.avoidEventId ?? ""}>
              <option value="">No earlier event</option>
              {pastEvents.filter((p) => p.id !== v?.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <p className="mt-1 text-xs text-slate-500">Tries not to give anyone the same person as in that event.</p></div>
          <label className="flex items-start gap-3 self-center text-sm">
            <input type="checkbox" name="showDepartment" defaultChecked={v?.showDepartment ?? true} disabled={locked} className="mt-0.5 accent-brand-600" />
            <span><span className="font-medium text-slate-900">Show the person&apos;s department on the gift tag</span>
              <span className="block text-slate-500">Helps when two people share a name.</span></span>
          </label>
        </div>
      </section>
      <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm">
        <input type="checkbox" name="simpleMode" defaultChecked={v?.simpleMode ?? true} disabled={locked} className="mt-0.5 accent-brand-600" />
        <span><span className="font-medium text-slate-900">Keep it simple</span>
          <span className="block text-slate-500">Everyone on the list is in. No replies or wishlists: people open the link, unwrap a gift and see their name.</span></span>
      </label>
      <SubmitButton pendingText="Saving…">{v ? "Save changes" : "Create event"}</SubmitButton>
    </form>
  );
}
