import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { combineToPdf } from "./doc-combine";

// 1x1 PNG
const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==", "base64"));

async function pdfWith(pages: number) {
  const d = await PDFDocument.create();
  for (let i = 0; i < pages; i++) d.addPage();
  return d.save();
}

describe("combineToPdf", () => {
  it("joins PDFs and photos in order into one PDF", async () => {
    const r = await combineToPdf([
      { name: "front.png", mime: "image/png", bytes: PNG },
      { name: "slips.pdf", mime: "application/pdf", bytes: await pdfWith(3) },
    ], "Aadhaar");
    expect(r.pages).toBe(4);
    expect((await PDFDocument.load(r.bytes)).getPageCount()).toBe(4);
  });
  it("names the file that can't be read", async () => {
    await expect(combineToPdf([{ name: "bad.pdf", mime: "application/pdf", bytes: new Uint8Array([1, 2, 3]) }], "x"))
      .rejects.toThrow("bad.pdf");
  });
  it("refuses Word files", async () => {
    await expect(combineToPdf([{ name: "cv.docx", mime: "application/msword", bytes: new Uint8Array() }], "x"))
      .rejects.toThrow("cv.docx");
  });
});
