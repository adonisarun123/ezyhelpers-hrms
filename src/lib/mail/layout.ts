/** Email HTML building blocks. Pure, so every email can be tested. Inline styles only: mail apps drop <style>. */

export const esc = (s: unknown) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const BRAND = "#043a8f";
const INK = "#0f172a", MUTED = "#64748b", LINE = "#e2e8f0";

export type Fact = [label: string, value: string];
export type Email = { subject: string; html: string; text: string };

export function button(label: string, href: string) {
  return `<p style="margin:24px 0 0"><a href="${esc(href)}" style="display:inline-block;background:${BRAND};color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600">${esc(label)}</a></p>`;
}

export function factsTable(facts: Fact[]) {
  const rows = facts.map(([k, v]) =>
    `<tr><td style="padding:6px 16px 6px 0;color:${MUTED};vertical-align:top;white-space:nowrap">${esc(k)}</td><td style="padding:6px 0;color:${INK};white-space:pre-line">${esc(v)}</td></tr>`);
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:16px 0 0;font-size:14px">${rows.join("")}</table>`;
}

export function dataTable(head: string[], rows: (string | number)[][]) {
  const align = (i: number) => (i === 0 ? "left" : "right");
  const th = head.map((h, i) => `<th style="padding:6px 8px;text-align:${align(i)};color:${MUTED};font-weight:600;border-bottom:1px solid ${LINE}">${esc(h)}</th>`);
  const tr = rows.map((r) => `<tr>${r.map((c, i) => `<td style="padding:6px 8px;text-align:${align(i)};border-bottom:1px solid ${LINE};color:${INK}">${esc(c)}</td>`).join("")}</tr>`);
  return `<table cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;font-size:13px;margin:8px 0 0"><thead><tr>${th.join("")}</tr></thead><tbody>${tr.join("")}</tbody></table>`;
}

export const heading = (s: string) => `<h2 style="margin:24px 0 4px;font-size:15px;color:${INK}">${esc(s)}</h2>`;
export const para = (s: string) => `<p style="margin:8px 0 0">${esc(s)}</p>`;
export const list = (items: string[]) =>
  `<ul style="margin:4px 0 0;padding-left:20px">${items.map((i) => `<li style="margin:3px 0">${esc(i)}</li>`).join("")}</ul>`;

export function page(o: { title: string; body: string; footer: string; wide?: boolean }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(o.title)}</title></head>
<body style="margin:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:${INK}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:${o.wide ? 720 : 560}px;background:#ffffff;border-radius:12px;border-top:4px solid ${BRAND}"><tr><td style="padding:24px">
<h1 style="margin:0;font-size:19px;color:${BRAND}">${esc(o.title)}</h1>
${o.body}
</td></tr></table>
<p style="margin:16px 0 0;font-size:12px;color:${MUTED}">${esc(o.footer)}</p>
</td></tr></table></body></html>`;
}
