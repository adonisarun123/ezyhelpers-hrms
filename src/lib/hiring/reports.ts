/** Hiring numbers worked out from applications and their stage history. */

export type RApp = {
  id: number;
  jobId: number;
  source: string | null;
  stageId: number;
  status: "active" | "hired" | "rejected" | "withdrawn";
  appliedAt: Date;
  closedAt: Date | null;
};
export type RStage = { id: number; name: string; position: number; kind: "active" | "hired" | "rejected" };
export type REvent = { applicationId: number | null; toStageId: number | null };

const DAY = 86_400_000;

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function daysBetween(a: Date, b: Date) {
  return Math.max(0, Math.round((b.getTime() - a.getTime()) / DAY));
}

/** Days from application to hire for every hired application. */
export function timeToHire(apps: RApp[]) {
  const days = apps.filter((a) => a.status === "hired" && a.closedAt).map((a) => daysBetween(a.appliedAt, a.closedAt!));
  return {
    hires: days.length,
    average: days.length ? Math.round(days.reduce((s, d) => s + d, 0) / days.length) : null,
    median: median(days),
  };
}

/**
 * Furthest pipeline stage each application reached (by position), looking at
 * its stage history and its current stage. Rejection columns don't count.
 */
export function furthestReached(apps: RApp[], stages: RStage[], events: REvent[]) {
  const pos = new Map(stages.map((s) => [s.id, s]));
  const best = new Map<number, number>();
  const bump = (appId: number, stageId: number | null) => {
    const st = stageId == null ? undefined : pos.get(stageId);
    if (!st || st.kind === "rejected") return;
    best.set(appId, Math.max(best.get(appId) ?? 0, st.position));
  };
  for (const a of apps) bump(a.id, a.stageId);
  for (const e of events) if (e.applicationId != null) bump(e.applicationId, e.toStageId);
  return best;
}

/** How many applications reached each (non-rejection) stage. */
export function funnel(apps: RApp[], stages: RStage[], events: REvent[]) {
  const reached = furthestReached(apps, stages, events);
  const order = stages.filter((s) => s.kind !== "rejected").sort((a, b) => a.position - b.position);
  return order.map((s) => ({
    stage: s.name,
    count: apps.filter((a) => (reached.get(a.id) ?? 0) >= s.position).length,
  }));
}

/** Per source: applications, how many got to an interview stage, hires and hire rate. */
export function sourceEffectiveness(apps: RApp[], stages: RStage[], events: REvent[]) {
  const reached = furthestReached(apps, stages, events);
  const interview = stages.find((s) => /interview/i.test(s.name) && s.kind === "active")
    ?? stages.filter((s) => s.kind === "active").sort((a, b) => a.position - b.position)[1];
  const rows = new Map<string, { source: string; applications: number; interviewed: number; hired: number; days: number[] }>();
  for (const a of apps) {
    const key = a.source?.trim() || "Not recorded";
    const r = rows.get(key) ?? { source: key, applications: 0, interviewed: 0, hired: 0, days: [] };
    r.applications++;
    if (interview && (reached.get(a.id) ?? 0) >= interview.position) r.interviewed++;
    if (a.status === "hired") {
      r.hired++;
      if (a.closedAt) r.days.push(daysBetween(a.appliedAt, a.closedAt));
    }
    rows.set(key, r);
  }
  return [...rows.values()]
    .map((r) => ({
      source: r.source,
      applications: r.applications,
      interviewed: r.interviewed,
      hired: r.hired,
      hireRate: r.applications ? r.hired / r.applications : 0,
      avgDaysToHire: r.days.length ? Math.round(r.days.reduce((s, d) => s + d, 0) / r.days.length) : null,
    }))
    .sort((a, b) => b.hired - a.hired || b.applications - a.applications);
}
