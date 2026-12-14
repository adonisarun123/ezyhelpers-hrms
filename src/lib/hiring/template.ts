/** Fills {{placeholders}} in an email template. Unknown ones are left blank. */
export function fillTemplate(text: string, vars: Record<string, string | null | undefined>): string {
  return text.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_, k: string) => vars[k.toLowerCase()] ?? "");
}

export const TEMPLATE_FIELDS = [
  "candidate_name", "job_title", "company_name", "interview_date", "interview_time",
  "interview_location", "offer_designation", "offer_ctc", "joining_date",
];

/** mailto: link that opens HR's own email app with the message filled in. */
export function mailtoLink(to: string, subject: string, body: string) {
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** mailto: link for several recipients (each address encoded, separated by commas as RFC 6068 expects). */
export function mailtoMany(to: string[], subject: string, body: string) {
  return `mailto:${to.map(encodeURIComponent).join(",")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** BCC-only mailto, so people in a group email don't see each other's addresses. */
export function mailtoBcc(bcc: string[], subject: string, body: string) {
  return `mailto:?bcc=${bcc.map(encodeURIComponent).join(",")}&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
