/**
 * Pulls contact details and basics out of CV text. This is a best-effort
 * guess: HR always sees and can correct what was filled in.
 */
import { emailKey, phoneKey } from "./keys";

export type ParsedCv = {
  name: string | null;
  email: string | null;
  phone: string | null;
  experienceYears: number | null;
  skills: string[];
  linkedinUrl: string | null;
};

/** Common skills to look for. Matching is case-insensitive on whole words. */
export const SKILL_WORDS = [
  // Office and admin
  "Excel", "MS Office", "Word", "PowerPoint", "Tally", "GST", "Accounting", "Bookkeeping", "Payroll",
  "Data Entry", "Typing", "Communication", "Customer Service", "Customer Support", "Telecalling",
  "Sales", "Marketing", "Digital Marketing", "SEO", "Social Media", "Recruitment", "HR", "Operations",
  "Team Management", "Negotiation", "CRM", "Back Office", "Front Office", "Reception",
  // Tech
  "JavaScript", "TypeScript", "React", "Next.js", "Node.js", "Python", "Java", "SQL", "PHP",
  "HTML", "CSS", "Android", "Flutter", "AWS", "Figma",
  // Field / home services
  "Cooking", "Cleaning", "Housekeeping", "Babysitting", "Child Care", "Elderly Care", "Patient Care",
  "Nursing", "Driving", "Laundry", "Gardening", "Security", "Delivery",
  // Languages
  "English", "Hindi", "Kannada", "Tamil", "Telugu", "Malayalam", "Marathi", "Bengali",
];

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const PHONE_RE = /(?:\+?\s?91[\s-]*)?(?:\(?0\)?[\s-]*)?[6-9](?:[\s-]?\d){9}(?!\d)/;
const LINKEDIN_RE = /(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/[A-Za-z0-9_-]+\/?/i;
const NOT_NAME = /\b(resume|curriculum|vitae|cv|profile|objective|summary|address|email|phone|mobile|contact|career|page)\b/i;

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function findSkills(text: string, words: string[] = SKILL_WORDS): string[] {
  const found: string[] = [];
  for (const w of words) {
    const re = new RegExp(`(?<![A-Za-z0-9])${escapeRe(w)}(?![A-Za-z0-9])`, "i");
    if (re.test(text)) found.push(w);
  }
  return found;
}

function titleCase(s: string) {
  return s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

/** "Naukri_RahulSharma[5y_2m].pdf" → { name: "Rahul Sharma", years: 5.2 } */
export function parseFileName(fileName: string): { name: string | null; years: number | null } {
  const base = fileName.replace(/\.[a-z0-9]+$/i, "");
  let years: number | null = null;
  const exp = base.match(/\[(\d{1,2})y[_\s-]?(\d{1,2})m\]/i);
  if (exp) years = Math.round((Number(exp[1]) + Number(exp[2]) / 12) * 10) / 10;
  const cleaned = base
    .replace(/\[.*?\]|\(.*?\)/g, " ")
    .replace(/^(naukri|linkedin|indeed|apna|workindia|foundit|monster|resume|cv)[_\s-]+/i, "")
    .replace(/[_\s-]+(resume|cv|updated|latest|final|new|biodata)\b.*$/i, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_\-.\d]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const words = cleaned.split(" ").filter(Boolean);
  const name = words.length >= 2 && words.length <= 4 && !NOT_NAME.test(cleaned) && /^[A-Za-z ]+$/.test(cleaned)
    ? titleCase(cleaned) : null;
  return { name, years };
}

function guessName(text: string): string | null {
  const labelled = text.match(/^\s*name\s*[:\-–]\s*([A-Za-z][A-Za-z .]{2,40})$/im);
  if (labelled) return titleCase(labelled[1].trim().replace(/\s+/g, " "));
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 8);
  for (const l of lines) {
    if (EMAIL_RE.test(l) || PHONE_RE.test(l) || NOT_NAME.test(l)) continue;
    const clean = l.replace(/[^A-Za-z .]/g, "").replace(/\s+/g, " ").trim();
    const words = clean.split(" ").filter((w) => w.length > 0);
    if (words.length >= 2 && words.length <= 4 && clean.length <= 40 && clean.length >= l.length * 0.8) {
      return titleCase(clean);
    }
  }
  return null;
}

function guessExperience(text: string): number | null {
  const re = /(\d{1,2}(?:\.\d{1,2})?)\s*\+?\s*(?:years?|yrs?)(?:\s*(?:and\s*)?(\d{1,2})\s*(?:months?|mos?))?(?:\s+of)?(?:\s+\w+){0,3}?\s+(?:experience|exp)\b/gi;
  let best: number | null = null;
  for (const m of text.matchAll(re)) {
    const v = Number(m[1]) + (m[2] ? Number(m[2]) / 12 : 0);
    if (v > 0 && v <= 45 && (best === null || v > best)) best = v;
  }
  if (best === null) {
    const alt = text.match(/experience\s*[:\-–]?\s*(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years?|yrs?)/i);
    if (alt) best = Number(alt[1]);
  }
  return best === null ? null : Math.round(best * 10) / 10;
}

export function parseCvText(text: string, fileName = ""): ParsedCv {
  const fromFile = parseFileName(fileName);
  const email = text.match(EMAIL_RE)?.[0] ?? null;
  const rawPhone = text.match(PHONE_RE)?.[0] ?? null;
  const pk = phoneKey(rawPhone);
  const li = text.match(LINKEDIN_RE)?.[0] ?? null;
  return {
    name: guessName(text) ?? fromFile.name,
    email: emailKey(email),
    phone: pk ? `+91 ${pk.slice(0, 5)} ${pk.slice(5)}` : null,
    experienceYears: guessExperience(text) ?? fromFile.years,
    skills: findSkills(text),
    linkedinUrl: li ? (li.startsWith("http") ? li : `https://${li}`) : null,
  };
}
