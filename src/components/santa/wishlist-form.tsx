"use client";
import { useState } from "react";
import { SubmitButton } from "@/components/submit-button";

type Idea = { title: string; link?: string; note?: string };
const MAX = 10;

export function WishlistForm({ action, ideas, likes, avoid, dietary, deliveryNote }: {
  action: (fd: FormData) => Promise<void>;
  ideas: Idea[];
  likes: string | null;
  avoid: string | null;
  dietary: string | null;
  deliveryNote: string | null;
}) {
  const [rows, setRows] = useState<Idea[]>(ideas.length ? ideas : [{ title: "" }]);
  const set = (i: number, k: keyof Idea, v: string) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  return (
    <form action={action} className="space-y-5">
      <fieldset className="space-y-3">
        <legend className="mb-1 font-serif text-xl text-[#103D32]">What would you love to receive?</legend>
        <p className="text-sm text-slate-600">Add up to {MAX} ideas, best first. A shop link (Amazon, Flipkart, Myntra…) or just a few words both work.</p>
        {rows.map((r, i) => (
          <div key={i} className="rounded-xl border border-[#e8dcc4] bg-white p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Idea {i + 1}</span>
              {rows.length > 1 && <button type="button" onClick={() => setRows((x) => x.filter((_, j) => j !== i))} className="min-h-11 px-2 text-sm text-[#A3213B]">Remove</button>}
            </div>
            <label className="santa-label" htmlFor={`t${i}`}>Gift idea</label>
            <input id={`t${i}`} name={`idea_title_${i}`} className="santa-input" maxLength={120} value={r.title} onChange={(e) => set(i, "title", e.target.value)} placeholder="e.g. A good coffee mug" />
            <label className="santa-label mt-2" htmlFor={`l${i}`}>Shop link (optional)</label>
            <input id={`l${i}`} name={`idea_link_${i}`} className="santa-input" inputMode="url" maxLength={500} value={r.link ?? ""} onChange={(e) => set(i, "link", e.target.value)} placeholder="https://" />
            <label className="santa-label mt-2" htmlFor={`n${i}`}>Note (optional)</label>
            <input id={`n${i}`} name={`idea_note_${i}`} className="santa-input" maxLength={300} value={r.note ?? ""} onChange={(e) => set(i, "note", e.target.value)} placeholder="Size, colour…" />
          </div>
        ))}
        {rows.length < MAX && (
          <button type="button" onClick={() => setRows((x) => [...x, { title: "" }])} className="min-h-11 rounded-full border border-dashed border-[#103D32]/40 px-4 text-sm font-medium text-[#103D32]">+ Add another idea</button>
        )}
      </fieldset>

      <div>
        <label className="santa-label" htmlFor="likes">Things you like (optional)</label>
        <textarea id="likes" name="likes" rows={2} maxLength={1000} className="santa-input" defaultValue={likes ?? ""} placeholder="Hobbies, favourite colours, books, snacks, clothing size…" />
      </div>
      <div>
        <label className="santa-label" htmlFor="avoid">Please avoid (optional)</label>
        <input id="avoid" name="avoid" maxLength={500} className="santa-input" defaultValue={avoid ?? ""} placeholder="e.g. No scented candles" />
      </div>
      <div>
        <label className="santa-label" htmlFor="dietary">Food notes or allergies (optional)</label>
        <input id="dietary" name="dietary" maxLength={300} className="santa-input" defaultValue={dietary ?? ""} placeholder="e.g. Vegetarian, nut allergy" />
        <p className="mt-1 text-xs text-slate-500">Only your Secret Santa sees this. HR doesn&apos;t. Clear it any time.</p>
      </div>
      <div>
        <label className="santa-label" htmlFor="deliveryNote">Handover note (optional)</label>
        <input id="deliveryNote" name="deliveryNote" maxLength={300} className="santa-input" defaultValue={deliveryNote ?? ""} placeholder="e.g. Leave it at my desk, 2nd floor" />
        <p className="mt-1 text-xs text-slate-500">No home address needed.</p>
      </div>
      <SubmitButton className="santa-btn w-full sm:w-auto" pendingText="Saving…">Save my wishlist</SubmitButton>
    </form>
  );
}
