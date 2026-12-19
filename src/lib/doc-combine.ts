import { PDFDocument } from "pdf-lib";

export type DocPart = { name: string; mime: string; bytes: Uint8Array };

const A4 = { w: 595.28, h: 841.89 };
const MARGIN = 24;

/**
 * Joins PDFs and JPG/PNG photos into one PDF, in the order given. Each photo
 * gets its own A4 page, scaled to fit (landscape photos get a landscape page).
 * Throws with a readable message when a part can't be read.
 */
export async function combineToPdf(parts: DocPart[], title: string) {
  const out = await PDFDocument.create();
  out.setTitle(title);
  for (const p of parts) {
    if (p.mime === "application/pdf") {
      let src: PDFDocument;
      try {
        src = await PDFDocument.load(p.bytes, { ignoreEncryption: true });
      } catch {
        throw new Error(`${p.name} could not be read as a PDF.`);
      }
      const pages = await out.copyPages(src, src.getPageIndices());
      pages.forEach((pg) => out.addPage(pg));
    } else if (p.mime === "image/jpeg" || p.mime === "image/png") {
      let img;
      try {
        img = p.mime === "image/png" ? await out.embedPng(p.bytes) : await out.embedJpg(p.bytes);
      } catch {
        throw new Error(`${p.name} could not be read as a photo.`);
      }
      const landscape = img.width > img.height;
      const pw = landscape ? A4.h : A4.w, ph = landscape ? A4.w : A4.h;
      const scale = Math.min((pw - MARGIN * 2) / img.width, (ph - MARGIN * 2) / img.height, 1);
      const w = img.width * scale, h = img.height * scale;
      const page = out.addPage([pw, ph]);
      page.drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
    } else {
      throw new Error(`${p.name} can't be joined into a PDF. Only PDFs and JPG or PNG photos can.`);
    }
  }
  return { bytes: await out.save(), pages: out.getPageCount() };
}
