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
  email: opt.refine((v) => v === null || /^\S+@\S+\.\S+$/.test(v), "Official email doesn't look right"),
  personalEmail: opt.refine((v) => v === null || /^\S+@\S+\.\S+$/.test(v), "Personal email doesn't look right"),
  phone: opt,
  officialPhone: opt,
  category: z.enum(["office_staff", "field_helper"]),
  payrollStatus: z.enum(["on_payroll", "off_payroll"]),
  status: z.enum(["active", "exited"]),
  designation: opt,
  department: opt,
  dateOfJoining: opt,
  dateOfExit: opt,
  dateOfBirth: opt,
  officeId: z.coerce.number().int().positive().nullable().catch(null),
  employmentType: z.enum(["permanent", "probation", "intern", "contract"]).catch("permanent"),
  probationEndDate: opt,
  workMode: z.enum(["office", "hybrid", "remote"]).catch("office"),
  reportingManagerId: z.coerce.number().int().positive().nullable().catch(null),
  gender: z.enum(["female", "male", "other"]).nullable().catch(null),
  fatherOrSpouseName: opt,
  address: opt,
  permanentAddress: opt,
  emergencyContactName: opt,
  emergencyContactPhone: opt,
  pan: opt.refine((v) => v === null || /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(v), "PAN should look like ABCDE1234F"),
  uan: opt.refine((v) => v === null || /^\d{12}$/.test(v), "UAN should be 12 digits"),
  esiNumber: opt,
  bankName: opt,
  bankAccount: opt,
  bankIfsc: opt.refine((v) => v === null || /^[A-Z]{4}0[A-Z0-9]{6}$/.test(v), "IFSC should look like HDFC0001234"),
  basic: money,
  hra: money,
  medical: money,
  conveyance: money,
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

/** Fields edited together on each tab of the employee profile. */
export const SECTIONS = {
  job: ["empCode", "name", "designation", "department", "category", "payrollStatus", "dateOfJoining", "dateOfExit"],
  work: ["officeId", "employmentType", "probationEndDate", "workMode", "reportingManagerId"],
  personal: ["email", "personalEmail", "phone", "officialPhone", "dateOfBirth", "gender", "fatherOrSpouseName", "address", "permanentAddress", "emergencyContactName", "emergencyContactPhone"],
  salary: ["basic", "hra", "medical", "conveyance", "special", "pfApplicable", "esiMode", "ptApplicable", "tdsApplicable", "openingFy", "openingGross", "openingTds"],
  bank: ["pan", "uan", "esiNumber", "bankName", "bankAccount", "bankIfsc"],
} as const satisfies Record<string, readonly (keyof EmployeeData)[]>;
export type Section = keyof typeof SECTIONS;

export const EMPLOYMENT_TYPES = {
  permanent: "Permanent",
  probation: "On probation",
  intern: "Intern",
  contract: "Contract",
} as const;

export const WORK_MODES = {
  office: "Work from office",
  hybrid: "Hybrid",
  remote: "Work from home",
} as const;

export const EXIT_REASONS = {
  resigned: "Resigned",
  absconding: "Absconding",
  terminated: "Terminated",
  retired: "Retired",
  contract_end: "Contract or internship ended",
  other: "Other",
} as const;
export type ExitReason = keyof typeof EXIT_REASONS;
