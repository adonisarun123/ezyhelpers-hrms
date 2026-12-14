/** Pure helpers for interview feedback from several panel members. */

export type FeedbackLike = {
  rating: number | null;
  recommendation: string | null;
  scores: Record<string, number> | null;
};

export const REC_ORDER = ["strong_yes", "yes", "no", "strong_no"] as const;

/** Turns "Communication, Cooking ,, Hindi" into a clean, de-duplicated list. */
export function parseScorecard(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/[,\n]/)) {
    const v = raw.trim().replace(/\s+/g, " ").slice(0, 60);
    if (v && !seen.has(v.toLowerCase())) {
      seen.add(v.toLowerCase());
      out.push(v);
    }
  }
  return out.slice(0, 12);
}

/** Keeps only scores 1-5 for criteria on the job's scorecard. */
export function cleanScores(criteria: string[], raw: Record<string, unknown>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of criteria) {
    const n = Number(raw[c]);
    if (Number.isInteger(n) && n >= 1 && n <= 5) out[c] = n;
  }
  return out;
}

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);

/** Combined view of everyone's feedback: average rating, hire votes and average per scorecard item. */
export function summarize(list: FeedbackLike[]) {
  const ratings = list.map((f) => f.rating).filter((r): r is number => typeof r === "number" && r >= 1 && r <= 5);
  const votes: Record<string, number> = { strong_yes: 0, yes: 0, no: 0, strong_no: 0 };
  for (const f of list) if (f.recommendation && f.recommendation in votes) votes[f.recommendation]++;
  const perCriterion = new Map<string, number[]>();
  for (const f of list) {
    for (const [k, v] of Object.entries(f.scores ?? {})) {
      if (typeof v === "number" && v >= 1 && v <= 5) perCriterion.set(k, [...(perCriterion.get(k) ?? []), v]);
    }
  }
  const yes = votes.strong_yes + votes.yes;
  const no = votes.strong_no + votes.no;
  return {
    count: list.length,
    avgRating: avg(ratings),
    votes,
    /** "hire" when every vote is yes, "no_hire" when every vote is no, "mixed" otherwise; null with no votes. */
    verdict: yes + no === 0 ? null : no === 0 ? "hire" : yes === 0 ? "no_hire" : "mixed",
    criteria: [...perCriterion.entries()].map(([name, xs]) => ({ name, avg: avg(xs)!, count: xs.length })),
  } as const;
}
