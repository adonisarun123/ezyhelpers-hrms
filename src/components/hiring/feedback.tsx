import type { InterviewFeedback } from "@/db/schema";
import { saveFeedback } from "@/app/(app)/hiring/actions";
import { REC } from "@/app/(app)/hiring/fmt";
import { summarize } from "@/lib/hiring/feedback";
import { StarsDisplay } from "./stars";
import { SubmitButton } from "../submit-button";

const VERDICT: Record<string, { label: string; cls: string }> = {
  hire: { label: "Panel says hire", cls: "bg-emerald-50 text-emerald-700" },
  no_hire: { label: "Panel says no", cls: "bg-red-50 text-red-700" },
  mixed: { label: "Panel is split", cls: "bg-amber-50 text-amber-800" },
};

/** Everyone's feedback on one interview, with a combined line on top when more than one person wrote in. */
export function FeedbackList({ list, showSummary = true }: { list: InterviewFeedback[]; showSummary?: boolean }) {
  if (!list.length) return null;
  const sum = summarize(list);
  return (
    <div className="mt-2 space-y-2">
      {showSummary && list.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm">
          <b>Combined</b>
          {sum.avgRating != null && <span>{sum.avgRating}/5 average</span>}
          {sum.verdict && <span className={`badge ${VERDICT[sum.verdict].cls}`}>{VERDICT[sum.verdict].label}</span>}
          <span className="text-slate-500">
            {Object.entries(sum.votes).filter(([, n]) => n).map(([k, n]) => `${n} ${REC[k].toLowerCase()}`).join(", ")}
          </span>
          {sum.criteria.length > 0 && (
            <span className="w-full text-xs text-slate-500">{sum.criteria.map((c) => `${c.name} ${c.avg}`).join(" · ")}</span>
          )}
        </div>
      )}
      {list.map((f) => (
        <div key={f.id} className="rounded-md bg-slate-50 p-2 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-slate-800">{f.authorName}</span>
            <StarsDisplay value={f.rating} />
            {f.recommendation && <b>{REC[f.recommendation]}</b>}
          </div>
          {Object.keys(f.scores ?? {}).length > 0 && (
            <div className="mt-1 text-xs text-slate-500">{Object.entries(f.scores).map(([k, v]) => `${k} ${v}/5`).join(" · ")}</div>
          )}
          {f.comments && <p className="mt-1 whitespace-pre-line text-slate-700">{f.comments}</p>}
        </div>
      ))}
    </div>
  );
}

/** The signed-in person's own feedback form for one interview. */
export function FeedbackForm({ interviewId, candidateId, status, mine, scorecard, fromMy }: {
  interviewId: number; candidateId: number; status: string; mine?: InterviewFeedback; scorecard: string[]; fromMy?: boolean;
}) {
  return (
    <form action={saveFeedback.bind(null, interviewId, candidateId)} className="mt-3 grid gap-3 sm:grid-cols-3">
      {fromMy && <input type="hidden" name="from" value="my" />}
      <select name="status" defaultValue={status === "scheduled" ? "completed" : status} className="input" aria-label="Outcome">
        <option value="completed">Interview done</option><option value="no_show">Candidate did not come</option>
        <option value="cancelled">Cancelled</option><option value="scheduled">Not happened yet</option>
      </select>
      <select name="rating" defaultValue={mine?.rating ?? ""} className="input" aria-label="Overall rating">
        <option value="">Overall rating</option>{[5, 4, 3, 2, 1].map((r) => <option key={r} value={r}>{"★".repeat(r)} {r}/5</option>)}
      </select>
      <select name="recommendation" defaultValue={mine?.recommendation ?? ""} className="input" aria-label="Recommendation">
        <option value="">Hire?</option>{Object.entries(REC).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      {scorecard.length > 0 && (
        <fieldset className="grid gap-2 sm:col-span-3 sm:grid-cols-2">
          <legend className="label">Scorecard (1 = poor, 5 = excellent)</legend>
          {scorecard.map((c, i) => (
            <label key={c} className="flex items-center justify-between gap-3 rounded-md border border-slate-200 px-3 py-1.5 text-sm">
              <span>{c}</span>
              <select name={`score_${i}`} defaultValue={mine?.scores?.[c] ?? ""} className="rounded border border-slate-200 px-2 py-1 text-sm" aria-label={`${c} score`}>
                <option value="">–</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          ))}
        </fieldset>
      )}
      <textarea name="feedback" defaultValue={mine?.comments ?? ""} className="input min-h-24 sm:col-span-3" placeholder="Strengths, concerns, anything HR should know" />
      <div className="sm:col-span-3"><SubmitButton pendingText="Saving…">Save my feedback</SubmitButton></div>
    </form>
  );
}
