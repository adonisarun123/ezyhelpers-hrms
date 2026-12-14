"use client";
import { useTransition } from "react";
import { markReminded } from "@/app/(app)/hiring/more-actions";

/**
 * Opens a ready-made reminder in HR's own email app or WhatsApp, and notes in the
 * candidate's history that it was opened. Nothing is sent automatically yet.
 */
export function ReminderButtons({ interviewId, candidateMail, candidateWhatsapp, panelMail, reminded }: {
  interviewId: number; candidateMail: string | null; candidateWhatsapp: string | null; panelMail: string | null; reminded: string | null;
}) {
  const [, start] = useTransition();
  const note = (who: "candidate" | "panel") => start(async () => { await markReminded(interviewId, who); });
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      {candidateWhatsapp && <a href={candidateWhatsapp} target="_blank" rel="noreferrer" className="btn-secondary !px-2.5 !py-1 text-xs" onClick={() => note("candidate")}>WhatsApp candidate</a>}
      {candidateMail && <a href={candidateMail} className="btn-secondary !px-2.5 !py-1 text-xs" onClick={() => note("candidate")}>Email candidate</a>}
      {panelMail && <a href={panelMail} className="btn-secondary !px-2.5 !py-1 text-xs" onClick={() => note("panel")}>Email panel</a>}
      {reminded ? <span className="badge bg-emerald-50 text-emerald-700">Reminded {reminded}</span> : <span className="badge bg-amber-50 text-amber-800">Not reminded yet</span>}
    </div>
  );
}
