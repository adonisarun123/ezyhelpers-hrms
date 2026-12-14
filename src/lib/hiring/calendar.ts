import type { Interview } from "@/db/schema";
import type { CalendarEvent } from "./ics";

const MODE: Record<string, string> = { in_person: "In person", phone: "Phone", video: "Video call" };
const COMPANY = process.env.COMPANY_NAME ?? "EzyHelpers";

/** The calendar entry for an interview. Same uid every time so a rescheduled invite replaces the old one. */
export function interviewEvent(iv: Interview, candidate: string, job: string): CalendarEvent {
  return {
    uid: `interview-${iv.id}@ezyhelpers-hrms`,
    start: iv.scheduledAt,
    durationMin: iv.durationMin,
    title: `Interview: ${candidate}, ${job} (${COMPANY})`,
    description: [`${iv.round} for ${job}`, `Mode: ${MODE[iv.mode] ?? iv.mode}`, iv.interviewers ? `With: ${iv.interviewers}` : ""].filter(Boolean).join("\n"),
    location: iv.location ?? MODE[iv.mode],
    // Minutes since 2020 always grows, so a later download replaces an earlier one.
    sequence: Math.floor((Date.now() - Date.UTC(2020, 0, 1)) / 60_000),
    cancelled: iv.status === "cancelled",
  };
}
