"use client";
import { useState, useTransition } from "react";

/** WhatsApp, email and copy buttons for one person's private link. Tapping any marks the link as sent. */
export function SendLink({ text, whatsapp, mail, markSent, copyLabel = "Copy message" }: {
  text: string;
  whatsapp: string | null;
  mail: string | null;
  markSent?: () => Promise<void>;
  copyLabel?: string;
}) {
  const [copied, setCopied] = useState(false);
  const [, start] = useTransition();
  const sent = () => { if (markSent) start(() => markSent()); };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      sent();
    } catch {
      window.prompt("Copy this message", text);
    }
  };
  const cls = "rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50";
  return (
    <div className="flex flex-wrap gap-1">
      {whatsapp && <a className={cls} href={whatsapp} target="_blank" rel="noreferrer" onClick={sent}>WhatsApp</a>}
      {mail && <a className={cls} href={mail} onClick={sent}>Email</a>}
      <button type="button" className={cls} onClick={copy} aria-live="polite">{copied ? "Copied ✓" : copyLabel}</button>
    </div>
  );
}
