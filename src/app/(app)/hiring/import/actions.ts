"use server";
import ExcelJS from "exceljs";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/auth";
import { parseApplicants, parseCsvText, type ApplicantRow } from "@/lib/hiring/applicant-import";
import { emailKey, phoneKey } from "@/lib/hiring/keys";
import { addToJob, findDuplicates, logEvent } from "@/lib/hiring/service";

export type ImportState = {
  error?: string;
  added?: number;
  existing?: { line: number; name: string; id: number }[];
  problems?: ApplicantRow[];
} | null;

async function readTable(file: File): Promise<unknown[][]> {
  const buf = Buffer.from(await file.arrayBuffer());
  if (/\.csv$/i.test(file.name)) return parseCsvText(buf.toString("utf8").replace(/^﻿/, ""));
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const out: unknown[][] = [];
  ws.eachRow({ includeEmpty: false }, (row) => out.push((row.values as unknown[]).slice(1)));
  return out;
}

export async function importApplicants(_prev: ImportState, fd: FormData): Promise<ImportState> {
  const s = await requirePermission("hiring");
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a file first." };
  if (!/\.(xlsx|csv)$/i.test(file.name)) return { error: "Upload an Excel (.xlsx) or .csv file. For old .xls files, open and save as .xlsx first." };
  if (file.size > 4_000_000) return { error: "That file is too big. Keep it under 4 MB." };
  let table: unknown[][];
  try {
    table = await readTable(file);
  } catch {
    return { error: "Could not read that file. Save it as .xlsx or .csv and try again." };
  }
  const { rows } = parseApplicants(table);
  if (!rows.length) return { error: "No applicants found. The sheet needs a heading row with a Name column." };
  const source = String(fd.get("source") ?? "") || null;
  const jobId = Number(fd.get("jobId")) || null;
  let added = 0;
  const existing: { line: number; name: string; id: number }[] = [];
  for (const r of rows.filter((x) => !x.error)) {
    const [dup] = await findDuplicates(r.email, r.phone);
    if (dup) {
      existing.push({ line: r.line, name: dup.name, id: dup.id });
      if (jobId) await addToJob(dup.id, jobId, source, s.email);
      continue;
    }
    const { line: _line, error: _e, ...data } = r;
    void _line; void _e;
    const [c] = await db.insert(schema.candidates).values({
      ...data, emailKey: emailKey(r.email), phoneKey: phoneKey(r.phone), source,
    }).returning({ id: schema.candidates.id });
    await logEvent({ candidateId: c.id, type: "created", text: `Imported from ${file.name}${source ? ` (${source})` : ""}`, userEmail: s.email });
    if (jobId) await addToJob(c.id, jobId, source, s.email);
    added++;
  }
  revalidatePath("/hiring", "layout");
  return { added, existing, problems: rows.filter((r) => r.error) };
}
