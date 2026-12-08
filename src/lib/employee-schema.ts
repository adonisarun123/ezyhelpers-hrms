import { z } from "zod";

const opt = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .nullable();
const money = z.coerce.number().int().min(0).max(10_000_000);

export const EmployeeSchema = z.object({
  empCode: z.string().trim().min(1, "Employee code is required"),
  name: z.string().trim().min(1, "Name is required"),
  email: opt,
  phone: opt,
  category: z.enum(["office_staff", "field_helper"]),
  payrollStatus: z.enum(["on_payroll", "off_payroll"]),
  status: z.enum(["active", "exited"]),
  designation: opt,
  department: opt,
  dateOfJoining: opt,
  dateOfExit: opt,
  dateOfBirth: opt,
  pan: opt.refine((v) => v === null || /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(v), "PAN should look like ABCDE1234F"),
  uan: opt.refine((v) => v === null || /^\d{12}$/.test(v), "UAN should be 12 digits"),
  esiNumber: opt,
  bankAccount: opt,
  bankIfsc: opt.refine((v) => v === null || /^[A-Z]{4}0[A-Z0-9]{6}$/.test(v), "IFSC should look like HDFC0001234"),
  basic: money,
  hra: money,
  special: money,
  pfApplicable: z.boolean(),
  esiMode: z.enum(["auto", "yes", "no"]),
  ptApplicable: z.boolean(),
  tdsApplicable: z.boolean(),
  openingFy: z.coerce.number().int().min(2020).max(2100).nullable(),
  openingGross: money,
  openingTds: money,
});

export type EmployeeData = z.infer<typeof EmployeeSchema>;
