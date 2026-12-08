import "server-only";

export const CV_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
  txt: "text/plain",
  rtf: "application/rtf",
};

export function cvExt(name: string) {
  return (name.split(".").pop() ?? "").toLowerCase();
}

/** Plain text from a PDF, Word (.docx) or text CV. Returns "" when it can't be read. */
export async function extractCvText(buf: Buffer, fileName: string): Promise<string> {
  const ext = cvExt(fileName);
  try {
    if (ext === "pdf") {
      const { extractText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(buf));
      const { text } = await extractText(pdf, { mergePages: true });
      return text;
    }
    if (ext === "docx") {
      const mammoth = await import("mammoth");
      const { value } = await mammoth.extractRawText({ buffer: buf });
      return value;
    }
    if (ext === "txt") return buf.toString("utf8");
    if (ext === "rtf") {
      return buf.toString("latin1").replace(/\\par[d]?/g, "\n").replace(/\{\*?\\[^{}]+}|[{}]|\\[a-z]+-?\d* ?/gi, "");
    }
  } catch {
    return "";
  }
  // Old .doc files: pull out readable runs of text.
  return (buf.toString("latin1").match(/[\x20-\x7E\n]{4,}/g) ?? []).join(" ");
}
