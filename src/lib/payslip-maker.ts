import { z } from "zod";

/** What the payslip maker posts to make a PDF. Totals are worked out again on the server. */
export const MakerSchema = z.object({
  employeeId: z.number().int().positive().nullable(),
  name: z.string().trim().min(1, "Enter the employee's name").max(120),
  empCode: z.string().trim().max(40),
  designation: z.string().trim().max(120),
  pan: z.string().trim().max(20),
  uan: z.string().trim().max(20),
  bankAccount: z.string().trim().max(30),
  period: z.string().regex(/^\d{4}-\d{2}$/, "Pick the month"),
  daysInMonth: z.number().int().min(28).max(31),
  lopDays: z.number().min(0).max(31),
  earnings: z.array(z.tuple([z.string().trim().min(1).max(60), z.number().int().min(0).max(100_000_000)])).max(12),
  deductions: z.array(z.tuple([z.string().trim().min(1).max(60), z.number().int().min(0).max(100_000_000)])).max(12),
  reimbursement: z.number().int().min(0).max(100_000_000),
  employer: z.array(z.tuple([z.string().trim().min(1).max(60), z.number().int().min(0).max(100_000_000)])).max(6),
  note: z.string().trim().max(160),
});
export type MakerInput = z.infer<typeof MakerSchema>;

export function makerTotals(m: Pick<MakerInput, "earnings" | "deductions" | "reimbursement">) {
  const gross = m.earnings.reduce((t, [, v]) => t + v, 0);
  const totalDeductions = m.deductions.reduce((t, [, v]) => t + v, 0);
  return { gross, totalDeductions, net: gross + m.reimbursement - totalDeductions };
}
