import { EmployeeSchema, type EmployeeData } from "./employee-schema";
import { splitGross } from "./payroll/engine";

/** Columns of the import template, in order. A trailing * marks required ones. */
export const IMPORT_COLUMNS = [
  "Employee code *",
  "Full name *",
  "Staff category *",
  "On payroll *",
  "Monthly gross salary",
  "Designation",
  "Department",
  "Official email",
  "Personal mobile",
  "Date of joining",
  "Date of birth",
  "PAN",
  "PF number (UAN)",
  "ESI number",
  "Bank name",
  "Bank account number",
  "Bank IFSC",
  "Gender",
  "Father's or spouse's name",
  "Current address",
  "Emergency contact name",
  "Emergency contact number",
  "Personal email",
  "Official phone",
  "Permanent home address",
] as const;

export const IMPORT_EXAMPLE = [
  "EH001", "Priya Sharma", "Office staff", "Yes", 30000, "Accounts Executive", "Accounts",
  "priya@example.com", "9876543210", "01-04-2025", "15-08-1995", "ABCDE1234F", "100200300400", "", "HDFC Bank", "123456789012", "HDFC0001234",
  "Female", "Ramesh Sharma", "12, 3rd Cross, Indiranagar, Bengaluru 560038", "Ramesh Sharma", "9876500000",
  "priya.sharma@gmail.com", "", "45, Gandhi Nagar, Mysuru 570001",
];

export type ImportRow = { line: number; data?: EmployeeData; error?: string; code: string; name: string };

const norm = (s: string) => s.toLowerCase().replace(/\*/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** Header text → field, accepting the template's names and a few common variants. */
const HEADERS: Record<string, string> = {
  "employee code": "empCode", "emp code": "empCode", code: "empCode",
  "full name": "name", name: "name",
  "staff category": "category", category: "category",
  "on payroll": "payroll", payroll: "payroll",
  "monthly gross salary": "gross", "monthly gross": "gross", gross: "gross", salary: "gross",
  designation: "designation", department: "department", email: "email", phone: "phone", mobile: "phone",
  "official email": "email", "work email": "email", "personal email": "personalEmail",
  "personal mobile": "phone", "personal phone": "phone", "mobile number": "phone",
  "official phone": "officialPhone", "official mobile": "officialPhone", "work phone": "officialPhone",
  "current address": "address", "permanent address": "permanentAddress", "permanent home address": "permanentAddress",
  "home address": "permanentAddress",
  "date of joining": "dateOfJoining", doj: "dateOfJoining", "joining date": "dateOfJoining",
  "date of birth": "dateOfBirth", dob: "dateOfBirth",
  pan: "pan", "pf number uan": "uan", uan: "uan",
  "esi number": "esiNumber", "esi ip number": "esiNumber",
  "bank account number": "bankAccount", "bank account": "bankAccount", "account number": "bankAccount",
  "bank ifsc": "bankIfsc", ifsc: "bankIfsc", "bank name": "bankName", bank: "bankName",
  gender: "gender", "father s or spouse s name": "fatherOrSpouseName", "father or spouse name": "fatherOrSpouseName",
  "father s name": "fatherOrSpouseName", address: "address",
  "emergency contact name": "emergencyContactName", "emergency contact number": "emergencyContactPhone",
  "emergency contact phone": "emergencyContactPhone",
};

/** Accepts a Date, DD-MM-YYYY, DD/MM/YYYY or YYYY-MM-DD. Returns YYYY-MM-DD, "" or null if unreadable. */
export function toIsoDate(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return "";
  if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  let y: number, mo: number, d: number;
  if (m) [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/))) [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

const text = (v: unknown) => {
  if (v === null || v === undefined) return "";
  if (typeof v === "object" && v !== null && "text" in v) return String((v as { text: unknown }).text).trim();
  if (typeof v === "object" && v !== null && "result" in v) return String((v as { result: unknown }).result).trim();
  return String(v).trim();
};

/** Validates sheet rows (first row = headers). Never touches the database. */
export function parseImport(table: unknown[][]): { rows: ImportRow[]; unknownHeaders: string[] } {
  const [head = [], ...body] = table;
  const fields = head.map((h) => HEADERS[norm(text(h))] ?? null);
  const unknownHeaders = head.map(text).filter((h, i) => h && !fields[i]);
  const rows: ImportRow[] = [];
  body.forEach((cells, i) => {
    const raw: Record<string, unknown> = {};
    fields.forEach((f, j) => { if (f) raw[f] = cells[j]; });
    const get = (k: string) => (k === "dateOfJoining" || k === "dateOfBirth" ? raw[k] : text(raw[k]));
    if (Object.values(raw).every((v) => text(v) === "")) return; // blank line
    const line = i + 2;
    const code = text(raw.empCode);
    const name = text(raw.name);
    const bad = (error: string) => rows.push({ line, code, name, error });

    const cat = text(raw.category).toLowerCase();
    const category = cat.startsWith("field") || cat === "helper" ? "field_helper" : cat.startsWith("office") ? "office_staff" : null;
    if (!category) return bad("Staff category must be \"Office staff\" or \"Field helper\".");
    const pay = text(raw.payroll).toLowerCase();
    const payrollStatus = ["yes", "y", "on payroll", "true"].includes(pay) ? "on_payroll"
      : ["no", "n", "not on payroll", "off payroll", "false"].includes(pay) ? "off_payroll" : null;
    if (!payrollStatus) return bad("On payroll must be Yes or No.");
    const grossText = text(raw.gross).replace(/[,\s₹]/g, "").replace(/^rs\.?/i, "");
    const gross = grossText === "" ? 0 : Number(grossText);
    if (!Number.isFinite(gross) || gross < 0) return bad("Monthly gross salary must be a number.");
    if (payrollStatus === "on_payroll" && gross <= 0) return bad("Staff on payroll need a monthly gross salary.");
    const doj = toIsoDate(get("dateOfJoining"));
    if (doj === null) return bad("Date of joining should look like 01-04-2025.");
    const dob = toIsoDate(get("dateOfBirth"));
    if (dob === null) return bad("Date of birth should look like 15-08-1995.");
    const s = splitGross(Math.round(gross));
    const g = text(raw.gender).toLowerCase();
    const gender = g.startsWith("f") ? "female" : g.startsWith("m") ? "male" : g ? "other" : null;

    const r = EmployeeSchema.safeParse({
      empCode: code, name, email: text(raw.email), personalEmail: text(raw.personalEmail),
      phone: text(raw.phone), officialPhone: text(raw.officialPhone), category, payrollStatus,
      status: "active", designation: text(raw.designation), department: text(raw.department),
      dateOfJoining: doj, dateOfExit: "", dateOfBirth: dob, gender,
      officeId: null, employmentType: "permanent", probationEndDate: "", workMode: "office", reportingManagerId: null,
      fatherOrSpouseName: text(raw.fatherOrSpouseName), address: text(raw.address),
      permanentAddress: text(raw.permanentAddress), emergencyContactName: text(raw.emergencyContactName), emergencyContactPhone: text(raw.emergencyContactPhone),
      bankName: text(raw.bankName),
      pan: text(raw.pan).toUpperCase(), uan: text(raw.uan).replace(/\s/g, ""), esiNumber: text(raw.esiNumber),
      bankAccount: text(raw.bankAccount).replace(/\s/g, ""), bankIfsc: text(raw.bankIfsc).toUpperCase(),
      basic: s.basic, hra: s.hra, medical: s.medical, conveyance: s.conveyance, special: s.special,
      pfApplicable: true, esiMode: "auto", ptApplicable: true, tdsApplicable: true,
      openingFy: null, openingGross: 0, openingTds: 0,
    });
    if (!r.success) return bad(r.error.issues[0].message);
    rows.push({ line, code, name, data: r.data });
  });
  // Duplicate codes inside the file
  const seen = new Map<string, number>();
  for (const r of rows) {
    if (!r.data) continue;
    const k = r.code.toLowerCase();
    if (seen.has(k)) { r.error = `Same employee code as line ${seen.get(k)}.`; r.data = undefined; }
    else seen.set(k, r.line);
  }
  return { rows, unknownHeaders };
}

/** Minimal CSV reader: commas, quoted fields with "" escapes, CRLF or LF. */
export function parseCsv(src: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  const s = src.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); out.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); out.push(row); }
  return out;
}
