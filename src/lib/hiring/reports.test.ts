import { describe, expect, it } from "vitest";
import { funnel, median, sourceEffectiveness, timeToHire, type RApp, type RStage } from "./reports";

const stages: RStage[] = [
  { id: 1, name: "Applied", position: 1, kind: "active" },
  { id: 2, name: "Screening", position: 2, kind: "active" },
  { id: 3, name: "Interview", position: 3, kind: "active" },
  { id: 4, name: "Offer", position: 4, kind: "active" },
  { id: 5, name: "Hired", position: 5, kind: "hired" },
  { id: 6, name: "Rejected", position: 6, kind: "rejected" },
];
const d = (s: string) => new Date(`${s}T00:00:00Z`);
const apps: RApp[] = [
  { id: 1, jobId: 1, source: "Naukri", stageId: 5, status: "hired", appliedAt: d("2026-11-01"), closedAt: d("2026-11-21") },
  { id: 2, jobId: 1, source: "Naukri", stageId: 6, status: "rejected", appliedAt: d("2026-11-01"), closedAt: d("2026-11-05") },
  { id: 3, jobId: 1, source: "Referral", stageId: 5, status: "hired", appliedAt: d("2026-11-10"), closedAt: d("2026-11-20") },
  { id: 4, jobId: 1, source: null, stageId: 1, status: "active", appliedAt: d("2026-11-10"), closedAt: null },
];
const events = [{ applicationId: 2, toStageId: 3 }, { applicationId: 2, toStageId: 6 }];

describe("hiring reports", () => {
  it("median", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNull();
  });
  it("time to hire", () => {
    expect(timeToHire(apps)).toEqual({ hires: 2, average: 15, median: 15 });
  });
  it("funnel counts the furthest stage reached, even after rejection", () => {
    expect(funnel(apps, stages, events)).toEqual([
      { stage: "Applied", count: 4 }, { stage: "Screening", count: 3 }, { stage: "Interview", count: 3 },
      { stage: "Offer", count: 2 }, { stage: "Hired", count: 2 },
    ]);
  });
  it("source effectiveness", () => {
    const rows = sourceEffectiveness(apps, stages, events);
    expect(rows[0]).toMatchObject({ source: "Naukri", applications: 2, interviewed: 2, hired: 1, hireRate: 0.5, avgDaysToHire: 20 });
    expect(rows.find((r) => r.source === "Not recorded")).toMatchObject({ applications: 1, hired: 0 });
  });
});
