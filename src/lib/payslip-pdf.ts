import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import type { Payslip, PayrollRun } from "@/db/schema";
import { categoryLabel, num, periodLabel } from "./format";
import { rupeesInWords } from "./words";
import { BRAND_LOGO_PNG_BASE64 } from "./brand-logo";

const COMPANY = process.env.COMPANY_NAME ?? "EzyHelpers";
const ADDRESS = process.env.COMPANY_ADDRESS ?? "Bengaluru, Karnataka";

export async function renderPayslipPdf(p: Payslip, run: PayrollRun) {
  const doc = await PDFDocument.create();
  doc.setTitle(`Payslip ${p.empCode} ${periodLabel(run.year, run.month)}`);
  doc.setAuthor(COMPANY);
  const page = doc.addPage([595, 842]); // A4
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.12, 0.14, 0.18);
  const muted = rgb(0.42, 0.45, 0.5);
  const line = rgb(0.85, 0.87, 0.9);
  const brand = rgb(0.016, 0.227, 0.561); // logo navy #043a8f
  const logo = await doc.embedPng(Buffer.from(BRAND_LOGO_PNG_BASE64, "base64"));
  const logoH = 52, logoW = (logoH * logo.width) / logo.height;
  const L = 48, R = 547;

  const text = (s: string, x: number, y: number, o: { size?: number; b?: boolean; color?: typeof ink } = {}) =>
    page.drawText(s, { x, y, size: o.size ?? 10, font: o.b ? bold : font, color: o.color ?? ink });
  const right = (s: string, xr: number, y: number, o: { size?: number; b?: boolean } = {}) => {
    const f = o.b ? bold : font;
    const size = o.size ?? 10;
    page.drawText(s, { x: xr - f.widthOfTextAtSize(s, size), y, size, font: f, color: ink });
  };
  const rule = (y: number) =>
    page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: 0.7, color: line });

  let y = 790;
  page.drawImage(logo, { x: L, y: y - 20, width: logoW, height: logoH });
  const tx = L + logoW + 10;
  text(COMPANY, tx, y, { size: 18, b: true, color: brand });
  right("PAYSLIP", R, y, { size: 14, b: true });
  y -= 16;
  text(ADDRESS, tx, y, { size: 9, color: muted });
  right(periodLabel(run.year, run.month), R, y, { size: 10 });
  y -= 18;
  rule(y);

  const details: [string, string][] = [
    ["Employee", p.name],
    ["Employee code", p.empCode],
    ["Designation", p.designation ?? "-"],
    ["Category", categoryLabel(p.category)],
    ["PAN", p.pan ?? "-"],
    ["UAN", p.uan ?? "-"],
    ["ESI number", p.esiNumber ?? "-"],
    ["Bank account", p.bankAccount ? `XXXX${p.bankAccount.slice(-4)}` : "-"],
    ["Days in month", String(p.daysInMonth)],
    ["Paid days", String(p.paidDays)],
    ["Loss of pay days", String(p.lopDays)],
  ];
  y -= 20;
  const colX = [L, L + 250];
  details.forEach(([k, v], i) => {
    const cx = colX[i % 2];
    const cy = y - Math.floor(i / 2) * 16;
    text(k, cx, cy, { size: 9, color: muted });
    text(v, cx + 95, cy, { size: 9.5 });
  });
  y -= Math.ceil(details.length / 2) * 16 + 8;
  rule(y);

  const earnings: [string, number][] = [
    ["Basic", p.basic],
    ["House Rent Allowance", p.hra],
    ["Special Allowance", p.special],
    ...(p.incentive > 0 ? [["Bonus / Incentive", p.incentive] as [string, number]] : []),
  ];
  const deductions: [string, number][] = [
    ["Provident Fund", p.pfEmployee],
    ["ESI", p.esiEmployee],
    ["Professional Tax", p.pt],
    ["Income Tax (TDS)", p.tds],
    ["Advance / Other Recovery", p.recovery],
  ].filter(([, v]) => (v as number) > 0) as [string, number][];

  y -= 20;
  const mid = 300;
  text("Earnings", L, y, { b: true });
  right("Amount (Rs.)", mid - 20, y, { b: true });
  text("Deductions", mid, y, { b: true });
  right("Amount (Rs.)", R, y, { b: true });
  y -= 8;
  rule(y);
  const rows = Math.max(earnings.length, deductions.length, 1);
  for (let i = 0; i < rows; i++) {
    y -= 17;
    if (earnings[i]) {
      text(earnings[i][0], L, y);
      right(num(earnings[i][1]), mid - 20, y);
    }
    if (deductions[i]) {
      text(deductions[i][0], mid, y);
      right(num(deductions[i][1]), R, y);
    }
  }
  y -= 10;
  rule(y);
  y -= 16;
  text("Gross earnings", L, y, { b: true });
  right(num(p.gross), mid - 20, y, { b: true });
  text("Total deductions", mid, y, { b: true });
  right(num(p.totalDeductions), R, y, { b: true });
  y -= 10;
  rule(y);
  if (p.reimbursement > 0) {
    y -= 16;
    text("Reimbursement (not taxed)", L, y);
    right(num(p.reimbursement), mid - 20, y);
  }

  y -= 34;
  page.drawRectangle({ x: L, y: y - 12, width: R - L, height: 40, color: rgb(0.933, 0.969, 0.992) }); // brand-50
  text("Net pay", L + 12, y + 8, { size: 11, b: true });
  right(`Rs. ${num(p.net)}`, R - 12, y + 6, { size: 15, b: true });
  text(rupeesInWords(p.net), L + 12, y - 6, { size: 8.5, color: muted });

  y -= 50;
  text("Employer contributions (not deducted from pay)", L, y, { size: 9, b: true, color: muted });
  y -= 14;
  const employer: [string, number][] = [
    ["PF - pension (EPS)", p.pfEmployerEps],
    ["PF - provident fund (EPF)", p.pfEmployerEpf],
    ["ESI", p.esiEmployer],
  ].filter(([, v]) => (v as number) > 0) as [string, number][];
  if (!employer.length) text("None", L, y, { size: 9, color: muted });
  employer.forEach(([k, v]) => {
    text(k, L, y, { size: 9, color: muted });
    right(num(v), mid - 20, y, { size: 9 });
    y -= 13;
  });

  text("This is a system-generated payslip and does not need a signature.", L, 60, {
    size: 8,
    color: muted,
  });

  return doc.save();
}
