import type { Payslip, PayrollRun } from "@/db/schema";
import { monthBounds } from "./dates";

/**
 * EPF ECR 2.0 text upload: one line per member, fields joined by "#~#":
 * UAN, member name, gross wages, EPF wages, EPS wages, EDLI wages,
 * EPF contribution (employee), EPS contribution, EPF-EPS difference (employer),
 * NCP days, refund of advances.
 * VERIFY the layout against the current EPFO ECR file format before the first upload.
 */
export function buildEcr(slips: Payslip[]) {
  const rows = slips.filter((s) => s.pfEmployee > 0 && s.uan);
  const lines = rows.map((s) =>
    [
      s.uan,
      s.name.toUpperCase(),
      s.gross,
      s.pfWage,
      s.epsWage,
      s.edliWage,
      s.pfEmployee,
      s.pfEmployerEps,
      s.pfEmployerEpf,
      Math.round(s.lopDays), // NCP days. VERIFY how half days should be reported.
      0,
    ].join("#~#"),
  );
  return { text: lines.join("\n") + (lines.length ? "\n" : ""), count: rows.length };
}

/**
 * ESIC monthly contribution upload columns: IP number, IP name, days for which
 * wages were paid, total monthly wages, reason code for zero working days,
 * last working day. VERIFY against the template downloaded from the ESIC portal
 * (the portal may require the older .xls format; re-save from Excel if so).
 */
export function esicRows(slips: Payslip[], run: PayrollRun) {
  const { last } = monthBounds(run.year, run.month);
  return slips
    .filter((s) => s.esiNumber && (s.esiWage > 0 || s.paidDays === 0))
    .map((s) => ({
      ipNumber: s.esiNumber!,
      ipName: s.name.toUpperCase(),
      days: Math.floor(s.paidDays),
      wages: s.esiWage,
      reasonCode: s.paidDays === 0 ? "" : "0", // HR fills the reason code for zero-day rows. VERIFY.
      lastWorkingDay: s.paidDays === 0 ? last : "",
    }));
}
