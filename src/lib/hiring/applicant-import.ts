/**
 * Reads an applicant list exported from a job portal (Excel or CSV). Column
 * names differ between portals, so headings are matched loosely.
 */
import { emailKey, phoneKey, splitList } from "./keys";

export type ApplicantRow = {
  line: number;
  name: string;
  email: string | null;
  phone: string | null;
  location: string | null;
  experienceYears: number | null;
  currentTitle: string | null;
  currentCompany: string | null;
  skills: string[];
  currentCtc: number | null;
  expectedCtc: number | null;
  noticeDays: number | null;
  error?: string;
};

const ALIASES: Record<string, string[]> = {
  name: ["name", "full name", "candidate name", "applicant name", "candidate"],
  firstName: ["first name"],
  lastName: ["last name", "surname"],
  email: ["email", "email id", "email address", "e-mail", "mail id"],
  phone: ["phone", "mobile", "mobile number", "phone number", "contact", "contact number", "mobile no", "phone no", "whatsapp"],
  location: ["location", "city", "current location", "address", "area"],
  experience: ["experience", "total experience", "work experience", "experience (years)", "exp", "years of experience"],
  title: ["current title", "job title", "designation", "current designation", "role", "headline"],
  company: ["company", "current company", "employer", "current employer", "organisation", "organization"],
  skills: ["skills", "key skills", "skill"],
  currentCtc: ["current ctc", "current salary", "salary"],
  expectedCtc: ["expected ctc", "expected salary"],
  notice: ["notice period", "notice"],
};

const norm = (s: unknown) => String(s ?? "").trim().toLowerCase().replace(/[_:*]+/g, " ").replace(/\s+/g, " ").trim();

function cellText(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "object") {
    const o = v as { text?: unknown; result?: unknown; richText?: { text: string }[]; hyperlink?: string };
    if (o.richText) return o.richText.map((r) => r.text).join("");
    if (o.text != null) return cellText(o.text);
    if (o.result != null) return String(o.result);
    if (v instanceof Date) return v.toISOString().slice(0, 10);
  }
  return String(v).trim();
}

/** "3 years 6 months", "3.5", "3 Yrs" → 3.5 */
export function parseYears(s: string): number | null {
  if (!s) return null;
  const y = s.match(/(\d+(?:\.\d+)?)\s*(?:y|yr|yrs|year|years)?/i);
  const m = s.match(/(\d+)\s*(?:m|mo|mos|month|months)\b/i);
  if (!y && !m) return null;
  if (/^\s*\d+\s*(?:m|mo|mos|month|months)\b/i.test(s)) return Math.round((Number(m![1]) / 12) * 10) / 10;
  const v = Number(y![1]) + (m && y && m.index! > y.index! ? Number(m[1]) / 12 : 0);
  return Number.isFinite(v) && v <= 60 ? Math.round(v * 10) / 10 : null;
}

/** "4.5 LPA" → 450000 a year → kept as a monthly figure (37500). Plain numbers are taken as given. */
export function parseMoney(s: string): number | null {
  if (!s) return null;
  const n = Number((s.match(/[\d.,]+/)?.[0] ?? "").replace(/,/g, ""));
  if (!Number.isFinite(n) || n <= 0) return null;
  if (/lpa|lakh|lac|\bl\b/i.test(s)) return Math.round((n * 100000) / 12);
  return Math.round(n);
}

export function parseApplicants(table: unknown[][]): { rows: ApplicantRow[]; matched: string[] } {
  const headerIdx = table.findIndex((r) => r.some((c) => ALIASES.name.includes(norm(cellText(c))) || ALIASES.firstName.includes(norm(cellText(c)))));
  if (headerIdx < 0) return { rows: [], matched: [] };
  const header = table[headerIdx].map((c) => norm(cellText(c)));
  const col: Record<string, number> = {};
  for (const [key, names] of Object.entries(ALIASES)) {
    const i = header.findIndex((h) => names.includes(h));
    if (i >= 0) col[key] = i;
  }
  const get = (r: unknown[], k: string) => (col[k] == null ? "" : cellText(r[col[k]]));
  const rows: ApplicantRow[] = [];
  table.slice(headerIdx + 1).forEach((r, i) => {
    if (!r.some((c) => cellText(c))) return;
    const name = get(r, "name") || [get(r, "firstName"), get(r, "lastName")].filter(Boolean).join(" ");
    const email = emailKey(get(r, "email"));
    const phoneRaw = get(r, "phone");
    const pk = phoneKey(phoneRaw);
    const notice = get(r, "notice").match(/\d+/)?.[0];
    const row: ApplicantRow = {
      line: headerIdx + i + 2,
      name: name.replace(/\s+/g, " ").trim(),
      email,
      phone: pk ? `+91 ${pk.slice(0, 5)} ${pk.slice(5)}` : phoneRaw || null,
      location: get(r, "location") || null,
      experienceYears: parseYears(get(r, "experience")),
      currentTitle: get(r, "title") || null,
      currentCompany: get(r, "company") || null,
      skills: splitList(get(r, "skills")),
      currentCtc: parseMoney(get(r, "currentCtc")),
      expectedCtc: parseMoney(get(r, "expectedCtc")),
      noticeDays: notice ? (/month/i.test(get(r, "notice")) ? Number(notice) * 30 : Number(notice)) : null,
    };
    if (!row.name) row.error = "No name";
    else if (!email && !pk) row.error = "No email or mobile number";
    rows.push(row);
  });
  return { rows, matched: Object.keys(col) };
}

/** Minimal CSV reader that handles quoted cells. */
export function parseCsvText(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); out.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); out.push(row); }
  return out;
}
