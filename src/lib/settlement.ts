/**
 * Full and final settlement arithmetic. Amounts are whole rupees. The
 * gratuity rule follows the Payment of Gratuity Act as commonly applied
 * (VERIFY with your CA): 5+ years of service, 15/26 of the last Basic per
 * completed year, a part year over 6 months counts as a full year, capped.
 */
export const GRATUITY_CAP = 2_000_000; // VERIFY: ₹20 lakh ceiling for private employers.
export const GRATUITY_MIN_YEARS = 5;

export type SettlementFigures = {
  salaryAmount: number;
  leaveDays: number;
  leaveRate: number;
  gratuity: number;
  otherEarnings: number;
  noticeDays: number;
  noticeRate: number;
  advanceRecovery: number;
  otherDeductions: number;
};

export function settlementTotals(s: SettlementFigures) {
  const leaveAmount = Math.round(s.leaveDays * s.leaveRate);
  const noticeAmount = Math.round(s.noticeDays * s.noticeRate);
  const earnings = s.salaryAmount + leaveAmount + s.gratuity + s.otherEarnings;
  const deductions = noticeAmount + s.advanceRecovery + s.otherDeductions;
  return { leaveAmount, noticeAmount, earnings, deductions, net: earnings - deductions };
}

/** Whole years, months and days from joining to the last working day (both counted). */
export function serviceLength(joined: string, lastDay: string) {
  const [y1, m1, d1] = joined.split("-").map(Number);
  const [y2, m2, d2] = lastDay.split("-").map(Number);
  const end = new Date(Date.UTC(y2, m2 - 1, d2) + 86400000); // the day after, so the last day counts
  let years = end.getUTCFullYear() - y1;
  let months = end.getUTCMonth() + 1 - m1;
  let days = end.getUTCDate() - d1;
  if (days < 0) {
    months--;
    days += new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 0)).getUTCDate();
  }
  if (months < 0) { years--; months += 12; }
  return { years, months, days };
}

/** Suggested gratuity; 0 with a reason when not due. */
export function gratuityFor(joined: string | null, lastDay: string | null, monthlyBasic: number) {
  if (!joined || !lastDay) return { amount: 0, years: 0, reason: "Joining date or last working day is missing." };
  const len = serviceLength(joined, lastDay);
  if (len.years < GRATUITY_MIN_YEARS) {
    return { amount: 0, years: len.years, reason: `Service is ${len.years} year(s) ${len.months} month(s), under ${GRATUITY_MIN_YEARS} years.` };
  }
  const years = len.years + (len.months >= 6 && (len.months > 6 || len.days > 0) ? 1 : 0);
  const amount = Math.min(GRATUITY_CAP, Math.round((monthlyBasic * 15 * years) / 26));
  return { amount, years, reason: `${years} year(s) × 15/26 × last Basic of ₹${monthlyBasic.toLocaleString("en-IN")}.` };
}

/** Salary for the days worked in the last month, before any deductions. */
export function finalMonthPay(monthlyGross: number, daysInMonth: number, paidDays: number) {
  if (daysInMonth <= 0) return 0;
  return Math.round((monthlyGross * Math.max(0, Math.min(paidDays, daysInMonth))) / daysInMonth);
}
