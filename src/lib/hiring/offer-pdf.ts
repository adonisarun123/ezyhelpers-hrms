import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { rupeesInWords } from "../words";
import { BRAND_LOGO_PNG_BASE64 } from "../brand-logo";

const COMPANY = process.env.COMPANY_NAME ?? "EzyHelpers";
const ADDRESS = process.env.COMPANY_ADDRESS ?? "Bengaluru, Karnataka";

const fmtDate = (iso: string | null) =>
  iso ? new Date(`${iso}T00:00:00+05:30`).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" }) : "a date to be agreed";

/** A plain one-page offer letter. HR should review the wording before first use. */
export async function renderOfferPdf(o: {
  name: string; designation: string; ctcAnnual: number; joiningDate: string | null; expiresOn: string | null;
  location: string | null; notes: string | null; issuedOn: Date;
}) {
  const doc = await PDFDocument.create();
  doc.setTitle(`Offer letter - ${o.name}`);
  doc.setAuthor(COMPANY);
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.12, 0.14, 0.18);
  const muted = rgb(0.42, 0.45, 0.5);
  const brand = rgb(0.016, 0.227, 0.561); // logo navy #043a8f
  const logo = await doc.embedPng(Buffer.from(BRAND_LOGO_PNG_BASE64, "base64"));
  const logoH = 60, logoW = (logoH * logo.width) / logo.height;
  page.drawImage(logo, { x: 56, y: 842 - 40 - logoH, width: logoW, height: logoH });
  const L = 56, W = 595 - 112;
  // Standard fonts only cover Latin-1; swap the rupee sign.
  const clean = (s: string) => s.replace(/₹/g, "Rs. ").replace(/[^\x20-\xFF\n]/g, "");
  let y = 842 - 40 - logoH - 22;
  const write = (s: string, o2: { size?: number; b?: boolean; color?: typeof ink; gap?: number } = {}) => {
    const f = o2.b ? bold : font;
    const size = o2.size ?? 11;
    for (const para of clean(s).split("\n")) {
      let line = "";
      for (const w of para.split(" ")) {
        const t = line ? `${line} ${w}` : w;
        if (f.widthOfTextAtSize(t, size) > W) {
          page.drawText(line, { x: L, y, size, font: f, color: o2.color ?? ink });
          y -= size * 1.5;
          line = w;
        } else line = t;
      }
      page.drawText(line, { x: L, y, size, font: f, color: o2.color ?? ink });
      y -= size * 1.5;
    }
    y -= o2.gap ?? 6;
  };
  write(COMPANY, { size: 18, b: true, color: brand, gap: 0 });
  write(ADDRESS, { size: 9, color: muted, gap: 24 });
  write(`Date: ${fmtDate(o.issuedOn.toISOString().slice(0, 10))}`, { gap: 12 });
  write(`Dear ${o.name},`, { gap: 10 });
  write("Subject: Offer of employment", { b: true, gap: 10 });
  write(`We are pleased to offer you the position of ${o.designation} at ${COMPANY}${o.location ? `, based in ${o.location}` : ""}.`);
  write(`Your annual cost to company (CTC) will be ₹${o.ctcAnnual.toLocaleString("en-IN")} (${rupeesInWords(o.ctcAnnual)}). The detailed salary structure will be shared with your appointment letter.`);
  write(`Your expected date of joining is ${fmtDate(o.joiningDate)}.`);
  if (o.notes) write(o.notes);
  if (o.expiresOn) write(`Please confirm your acceptance by ${fmtDate(o.expiresOn)}, after which this offer will lapse.`);
  write("This offer is subject to verification of the documents and details you have shared with us.", { gap: 24 });
  write("We look forward to welcoming you to the team.", { gap: 36 });
  write("For " + COMPANY, { b: true, gap: 40 });
  write("Authorised signatory", { color: muted, gap: 40 });
  write("Accepted by: ____________________        Date: ______________", { color: muted });
  return doc.save();
}
