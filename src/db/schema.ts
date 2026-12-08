import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  integer,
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
  pan: text("pan"),
  uan: text("uan"),
  esiNumber: text("esi_number"),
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
    lopDays: integer("lop_days").notNull().default(0),
    paidDays: integer("paid_days").notNull(),
    basic: integer("basic").notNull(),
    hra: integer("hra").notNull(),
    special: integer("special").notNull(),
    gross: integer("gross").notNull(),
    pfWage: integer("pf_wage").notNull(),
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

export type Employee = typeof employees.$inferSelect;
export type NewEmployee = typeof employees.$inferInsert;
export type Payslip = typeof payslips.$inferSelect;
export type PayrollRun = typeof payrollRuns.$inferSelect;
export type User = typeof users.$inferSelect;
