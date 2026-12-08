import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  doublePrecision,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const roleEnum = pgEnum("role", ["hr_admin", "employee"]);
export const staffCategoryEnum = pgEnum("staff_category", ["office_staff", "field_helper"]);
export const payrollStatusEnum = pgEnum("payroll_status", ["on_payroll", "off_payroll"]);
export const employeeStatusEnum = pgEnum("employee_status", ["active", "exited"]);
export const esiModeEnum = pgEnum("esi_mode", ["auto", "yes", "no"]);
export const runStatusEnum = pgEnum("run_status", ["draft", "finalized"]);
export const attendanceStatusEnum = pgEnum("attendance_status", ["present", "absent", "half_day"]);
export const taxRegimeEnum = pgEnum("tax_regime", ["new", "old"]);
export const declarationStatusEnum = pgEnum("declaration_status", ["submitted", "approved", "rejected"]);
export const leaveStatusEnum = pgEnum("leave_status", ["pending", "approved", "rejected", "cancelled"]);

export const employees = pgTable("employees", {
  id: serial("id").primaryKey(),
  empCode: text("emp_code").notNull().unique(),
  name: text("name").notNull(),
  email: text("email"),
  phone: text("phone"),
  category: staffCategoryEnum("category").notNull(),
  payrollStatus: payrollStatusEnum("payroll_status").notNull(),
  status: employeeStatusEnum("status").notNull().default("active"),
  designation: text("designation"),
  department: text("department"),
  dateOfJoining: date("date_of_joining"),
  dateOfExit: date("date_of_exit"),
  dateOfBirth: date("date_of_birth"),
  gender: text("gender"),
  fatherOrSpouseName: text("father_or_spouse_name"),
  address: text("address"),
  emergencyContactName: text("emergency_contact_name"),
  emergencyContactPhone: text("emergency_contact_phone"),
  pan: text("pan"),
  uan: text("uan"),
  esiNumber: text("esi_number"),
  bankName: text("bank_name"),
  bankAccount: text("bank_account"),
  bankIfsc: text("bank_ifsc"),
  // Monthly salary structure in whole rupees (only used when on payroll).
  basic: integer("basic").notNull().default(0),
  hra: integer("hra").notNull().default(0),
  special: integer("special").notNull().default(0),
  pfApplicable: boolean("pf_applicable").notNull().default(true),
  esiMode: esiModeEnum("esi_mode").notNull().default("auto"),
  ptApplicable: boolean("pt_applicable").notNull().default(true),
  tdsApplicable: boolean("tds_applicable").notNull().default(true),
  // Pay and TDS for this financial year from before this system was used.
  openingFy: integer("opening_fy"),
  openingGross: integer("opening_gross").notNull().default(0),
  openingTds: integer("opening_tds").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: roleEnum("role").notNull(),
  employeeId: integer("employee_id").references(() => employees.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const payrollRuns = pgTable(
  "payroll_runs",
  {
    id: serial("id").primaryKey(),
    year: integer("year").notNull(),
    month: integer("month").notNull(),
    status: runStatusEnum("status").notNull().default("draft"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    finalizedAt: timestamp("finalized_at", { withTimezone: true }),
    /** Newline-separated notes from the last calculation, shown to HR. */
    warnings: text("warnings"),
    // TDS deposit (challan) for this month's salary, entered by HR; used in the 24Q sheet.
    tdsBsrCode: text("tds_bsr_code"),
    tdsChallanSerial: text("tds_challan_serial"),
    tdsDepositDate: date("tds_deposit_date"),
  },
  (t) => [uniqueIndex("payroll_runs_period").on(t.year, t.month)],
);

export const payslips = pgTable(
  "payslips",
  {
    id: serial("id").primaryKey(),
    runId: integer("run_id").notNull().references(() => payrollRuns.id, { onDelete: "cascade" }),
    employeeId: integer("employee_id").notNull().references(() => employees.id),
    // Snapshot of employee details at the time of the run.
    empCode: text("emp_code").notNull(),
    name: text("name").notNull(),
    designation: text("designation"),
    category: staffCategoryEnum("category").notNull(),
    pan: text("pan"),
    uan: text("uan"),
    esiNumber: text("esi_number"),
    bankAccount: text("bank_account"),
    daysInMonth: integer("days_in_month").notNull(),
    lopDays: doublePrecision("lop_days").notNull().default(0),
    paidDays: doublePrecision("paid_days").notNull(),
    basic: integer("basic").notNull(),
    hra: integer("hra").notNull(),
    special: integer("special").notNull(),
    // One-off amounts HR enters for this month.
    incentive: integer("incentive").notNull().default(0),
    reimbursement: integer("reimbursement").notNull().default(0),
    recovery: integer("recovery").notNull().default(0),
    extrasNote: text("extras_note"),
    taxRegime: taxRegimeEnum("tax_regime").notNull().default("new"),
    gross: integer("gross").notNull(),
    pfWage: integer("pf_wage").notNull(),
    epsWage: integer("eps_wage").notNull().default(0),
    edliWage: integer("edli_wage").notNull().default(0),
    pfEmployee: integer("pf_employee").notNull(),
    pfEmployerEps: integer("pf_employer_eps").notNull(),
    pfEmployerEpf: integer("pf_employer_epf").notNull(),
    edli: integer("edli").notNull(),
    pfAdmin: integer("pf_admin").notNull(),
    esiWage: integer("esi_wage").notNull(),
    esiEmployee: integer("esi_employee").notNull(),
    esiEmployer: integer("esi_employer").notNull(),
    pt: integer("pt").notNull(),
    tds: integer("tds").notNull(),
    totalDeductions: integer("total_deductions").notNull(),
    net: integer("net").notNull(),
    employerCost: integer("employer_cost").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  },
  (t) => [uniqueIndex("payslips_run_employee").on(t.runId, t.employeeId)],
);

/**
 * Statutory rates entered by HR on the Settings page. One row (id = 1).
 * Percentages are stored as percent values (12 = 12%).
 */
export const statutorySettings = pgTable("statutory_settings", {
  id: integer("id").primaryKey().default(1),
  pfEmployeePct: doublePrecision("pf_employee_pct"),
  pfEmployerPct: doublePrecision("pf_employer_pct"),
  pfEpsPct: doublePrecision("pf_eps_pct"),
  pfWageCeiling: integer("pf_wage_ceiling"),
  pfEdliPct: doublePrecision("pf_edli_pct"),
  pfAdminPct: doublePrecision("pf_admin_pct"),
  pfEpsAgeLimit: integer("pf_eps_age_limit"),
  esiWageLimit: integer("esi_wage_limit"),
  esiEmployeePct: doublePrecision("esi_employee_pct"),
  esiEmployerPct: doublePrecision("esi_employer_pct"),
  ptThreshold: integer("pt_threshold"),
  ptMonthly: integer("pt_monthly"),
  ptFebruary: integer("pt_february"),
  /** Weekly off days, 0 = Sunday … 6 = Saturday. */
  weeklyOff: integer("weekly_off").array().notNull().default(sql`'{0}'::integer[]`),
  verifiedBy: text("verified_by"),
  verifiedOn: date("verified_on"),
  // Employer details printed on Form 16 and the 24Q sheet.
  employerName: text("employer_name"),
  employerAddress: text("employer_address"),
  employerTan: text("employer_tan"),
  employerPan: text("employer_pan"),
  responsiblePerson: text("responsible_person"),
  responsibleDesignation: text("responsible_designation"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type OldRegimeSettings = {
  standardDeduction: number;
  rebateIncomeLimit: number;
  rebateMax: number;
  slabs: { upTo: number | null; ratePct: number }[];
  cap80c: number;
  cap80d: number;
  capHomeLoanInterest: number;
  cap80ccd1b: number;
  /** HRA exemption: share of Basic counted for metro and other cities. */
  hraMetroPct: number;
  hraOtherPct: number;
};

/** Income-tax rules per financial year, entered by HR. */
export const taxYears = pgTable("tax_years", {
  fyStart: integer("fy_start").primaryKey(),
  standardDeduction: integer("standard_deduction").notNull(),
  rebateIncomeLimit: integer("rebate_income_limit").notNull(),
  rebateMax: integer("rebate_max").notNull(),
  cessPct: doublePrecision("cess_pct").notNull(),
  surchargeThreshold: integer("surcharge_threshold").notNull(),
  /** [{ upTo: number | null, ratePct: number }], ascending. */
  slabs: jsonb("slabs").$type<{ upTo: number | null; ratePct: number }[]>().notNull(),
  /** Old-regime rules for staff who opt for it; null until HR fills them in. */
  oldRegime: jsonb("old_regime").$type<OldRegimeSettings>(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const holidays = pgTable("holidays", {
  id: serial("id").primaryKey(),
  date: date("date").notNull().unique(),
  name: text("name").notNull(),
});

export const leaveTypes = pgTable("leave_types", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  paid: boolean("paid").notNull().default(true),
  /** Days allowed per calendar year; 0 means no limit is tracked. */
  annualQuota: doublePrecision("annual_quota").notNull().default(0),
  active: boolean("active").notNull().default(true),
});

export const leaveRequests = pgTable("leave_requests", {
  id: serial("id").primaryKey(),
  employeeId: integer("employee_id").notNull().references(() => employees.id, { onDelete: "cascade" }),
  leaveTypeId: integer("leave_type_id").notNull().references(() => leaveTypes.id),
  fromDate: date("from_date").notNull(),
  toDate: date("to_date").notNull(),
  halfDay: boolean("half_day").notNull().default(false),
  days: doublePrecision("days").notNull(),
  reason: text("reason"),
  status: leaveStatusEnum("status").notNull().default("pending"),
  decidedBy: integer("decided_by").references(() => users.id, { onDelete: "set null" }),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const attendance = pgTable(
  "attendance",
  {
    id: serial("id").primaryKey(),
    employeeId: integer("employee_id").notNull().references(() => employees.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    status: attendanceStatusEnum("status").notNull(),
    /** Set when the employee checks in or out themselves. */
    checkInAt: timestamp("check_in_at", { withTimezone: true }),
    checkOutAt: timestamp("check_out_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("attendance_employee_date").on(t.employeeId, t.date)],
);

/** Investments and rent an employee declares for a financial year. */
export const taxDeclarations = pgTable(
  "tax_declarations",
  {
    id: serial("id").primaryKey(),
    employeeId: integer("employee_id").notNull().references(() => employees.id, { onDelete: "cascade" }),
    fyStart: integer("fy_start").notNull(),
    regime: taxRegimeEnum("regime").notNull().default("new"),
    rentMonthly: integer("rent_monthly").notNull().default(0),
    metroCity: boolean("metro_city").notNull().default(false),
    landlordPan: text("landlord_pan"),
    sec80c: integer("sec_80c").notNull().default(0),
    sec80d: integer("sec_80d").notNull().default(0),
    homeLoanInterest: integer("home_loan_interest").notNull().default(0),
    nps80ccd1b: integer("nps_80ccd1b").notNull().default(0),
    employeeNote: text("employee_note"),
    status: declarationStatusEnum("status").notNull().default("submitted"),
    hrNote: text("hr_note"),
    decidedBy: integer("decided_by").references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("tax_declarations_employee_fy").on(t.employeeId, t.fyStart)],
);

/** Who changed what, for every change made through the app. */
export const auditLog = pgTable("audit_log", {
  id: serial("id").primaryKey(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: text("entity_id"),
  summary: text("summary").notNull(),
  details: jsonb("details").$type<Record<string, unknown>>(),
});

export type TaxDeclaration = typeof taxDeclarations.$inferSelect;
export type AuditEntry = typeof auditLog.$inferSelect;
export type Employee = typeof employees.$inferSelect;
export type NewEmployee = typeof employees.$inferInsert;
export type Payslip = typeof payslips.$inferSelect;
export type PayrollRun = typeof payrollRuns.$inferSelect;
export type User = typeof users.$inferSelect;
export type LeaveType = typeof leaveTypes.$inferSelect;
export type LeaveRequest = typeof leaveRequests.$inferSelect;
export type Holiday = typeof holidays.$inferSelect;
export type StatutorySettings = typeof statutorySettings.$inferSelect;
export type TaxYear = typeof taxYears.$inferSelect;
