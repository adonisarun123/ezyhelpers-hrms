"use server";
import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { emailKey, phoneKey } from "@/lib/hiring/keys";
import { applyPublic, MAX_CV_BYTES } from "@/lib/hiring/service";

function back(jobId: number, msg: string): never {
  redirect(`/careers/${jobId}?error=${encodeURIComponent(msg)}#apply`);
}

export async function applyAction(jobId: number, fd: FormData) {
  // Bots fill every field; people never see this one.
  if (String(fd.get("website") ?? "")) redirect(`/careers/${jobId}?applied=1`);
  const [job] = await db.select().from(schema.jobOpenings)
    .where(and(eq(schema.jobOpenings.id, jobId), eq(schema.jobOpenings.status, "open"), eq(schema.jobOpenings.publicApply, true)));
  if (!job) redirect("/careers");
  const name = String(fd.get("name") ?? "").trim().replace(/\s+/g, " ");
  const email = emailKey(String(fd.get("email") ?? ""));
  const phoneRaw = String(fd.get("phone") ?? "");
  const pk = phoneKey(phoneRaw);
  if (name.length < 2 || name.length > 80) back(jobId, "Please enter your full name.");
  if (!pk) back(jobId, "Please enter a valid 10-digit mobile number.");
  if (String(fd.get("email") ?? "").trim() && !email) back(jobId, "That email address doesn't look right.");
  const exp = Number(String(fd.get("experience") ?? "").trim());
  const file = fd.get("cv");
  let cv: { buf: Buffer; fileName: string; mimeType: string } | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_CV_BYTES) back(jobId, "Your CV file is bigger than 4 MB.");
    if (!/\.(pdf|docx?)$/i.test(file.name)) back(jobId, "Please upload your CV as a PDF or Word file.");
    cv = { buf: Buffer.from(await file.arrayBuffer()), fileName: file.name.slice(0, 120), mimeType: file.type };
  }
  await applyPublic({
    jobId, name, email, phone: `+91 ${pk.slice(0, 5)} ${pk.slice(5)}`,
    location: String(fd.get("location") ?? "").trim().slice(0, 80) || null,
    experienceYears: Number.isFinite(exp) && exp >= 0 && exp <= 60 && String(fd.get("experience") ?? "").trim() ? exp : null,
    file: cv,
  });
  redirect(`/careers/${jobId}?applied=1`);
}
