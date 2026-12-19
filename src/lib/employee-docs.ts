/** Kinds of file HR keeps on an employee's record. */
export const DOC_KINDS = {
  aadhaar: "Aadhaar card",
  pan: "PAN card",
  photo: "Photo",
  resume: "Resume / CV",
  address_proof: "Address proof",
  bank_proof: "Bank proof (cancelled cheque or passbook)",
  education: "Education certificates",
  payslip: "Payslips (previous employer)",
  offer_letter: "Offer letter",
  appointment_letter: "Appointment letter",
  experience_letter: "Experience letter",
  relieving_letter: "Relieving letter",
  other: "Other",
} as const;
export type DocKind = keyof typeof DOC_KINDS;

/** One upload, all files together. Vercel caps a request at 4.5 MB. */
export const MAX_EMPLOYEE_DOC_BYTES = 4 * 1024 * 1024;
/** A combined document is served in one response, which Vercel also caps at 4.5 MB. */
export const MAX_COMBINED_DOC_BYTES = 4.3 * 1024 * 1024;

/** Files that can be joined into one PDF. */
export const canCombine = (mime: string) => mime === "application/pdf" || mime === "image/jpeg" || mime === "image/png";

const TYPES: Record<string, string> = {
  pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

/** The stored content type for an upload, from its file name; null if the type is not allowed. */
export function docMimeType(fileName: string): string | null {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  return TYPES[ext] ?? null;
}

/** PDFs and images open in the browser; Word files download. */
export const opensInline = (mime: string) => mime === "application/pdf" || mime.startsWith("image/");
