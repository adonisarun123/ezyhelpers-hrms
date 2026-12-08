"use client";
import { useMemo, useState } from "react";
import { logEmail } from "@/app/(app)/hiring/actions";
import { fillTemplate, mailtoLink } from "@/lib/hiring/template";

export type Tpl = { id: number; name: string; subject: string; body: string };

/**
 * Pick a template, check the filled-in message, then open it in HR's own email
 * app (Gmail/Outlook) or copy it to paste into WhatsApp.
 */
export function EmailComposer({ candidateId, to, templates, vars, initial }: {
  candidateId: number; to: string | null; templates: Tpl[]; vars: Record<string, string>; initial?: string;
}) {
  const start = templates.find((t) => t.name.toLowerCase().includes((initial ?? "").toLowerCase()) && initial) ?? templates[0];
  const [tplId, setTplId] = useState(start?.id ?? 0);
  const tpl = templates.find((t) => t.id === tplId);
  const filled = useMemo(() => ({
    subject: tpl ? fillTemplate(tpl.subject, vars) : "",
    body: tpl ? fillTemplate(tpl.body, vars) : "",
  }), [tpl, vars]);
  const [subject, setSubject] = useState(filled.subject);
  const [body, setBody] = useState(filled.body);
  const [copied, setCopied] = useState(false);

  const pick = (id: number) => {
    setTplId(id);
    const t = templates.find((x) => x.id === id);
    setSubject(t ? fillTemplate(t.subject, vars) : "");
    setBody(t ? fillTemplate(t.body, vars) : "");
  };

  if (!templates.length) return <p className="text-sm text-slate-500">No email templates yet. Add one in Hiring → Setup.</p>;

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="tpl">Template</label>
          <select id="tpl" className="input" value={tplId} onChange={(e) => pick(Number(e.target.value))}>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <div>
          <span className="label">To</span>
          <p className="py-2 text-sm text-slate-700">{to ?? <span className="text-amber-700">No email on file</span>}</p>
        </div>
      </div>
      <div>
        <label className="label" htmlFor="subj">Subject</label>
        <input id="subj" className="input" value={subject} onChange={(e) => setSubject(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="body">Message</label>
        <textarea id="body" className="input min-h-48 font-sans" value={body} onChange={(e) => setBody(e.target.value)} />
      </div>
      <div className="flex flex-wrap gap-2">
        {to && (
          <a className="btn" href={mailtoLink(to, subject, body)} onClick={() => { void logEmail(candidateId, subject); }}>
            Open in my email app
          </a>
        )}
        <button type="button" className="btn-secondary" onClick={async () => {
          await navigator.clipboard.writeText(`${subject}\n\n${body}`);
          setCopied(true);
          void logEmail(candidateId, subject);
          setTimeout(() => setCopied(false), 2000);
        }}>{copied ? "Copied" : "Copy text (for WhatsApp)"}</button>
      </div>
    </div>
  );
}
