import { sql } from "drizzle-orm";
import {
  boolean,
  customType,
  index,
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

/** Company offices and branches. Employees belong to one; holidays can be per office. */
export const offices = pgTable("offices", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  city: text("city"),
  /** Indian state, used to warn when Professional Tax rules differ from Karnataka's. */
  state: text("state"),
  address: text("address"),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const employees = pgTable("employees", {
  id: serial("id").primaryKey(),
  empCode: text("emp_code").notNull().unique(),
  name: text("name").notNull(),
  /** Official (work) email. Also used to match the person in Secret Santa. */
  email: text("email"),
  personalEmail: text("personal_email"),
  /** Personal mobile number. */
  phone: text("phone"),
  officialPhone: text("official_phone"),
  category: staffCategoryEnum("category").notNull(),
  payrollStatus: payrollStatusEnum("payroll_status").notNull(),
  status: employeeStatusEnum("status").notNull().default("active"),
  designation: text("designation"),
  department: text("department"),
  dateOfJoining: date("date_of_joining"),
  dateOfExit: date("date_of_exit"),
  officeId: integer("office_id").references(() => offices.id, { onDelete: "set null" }),
  /** permanent | probation | intern | contract */
  employmentType: text("employment_type").notNull().default("permanent"),
  probationEndDate: date("probation_end_date"),
  /** office | hybrid | remote */
  workMode: text("work_mode").notNull().default("office"),
  reportingManagerId: integer("reporting_manager_id"),
  /** Why they left: resigned | absconding | terminated | retired | contract_end | other. */
  exitReason: text("exit_reason"),
  exitNote: text("exit_note"),
  /** Final salary is held (e.g. absconding) and left out of payroll until cleared. */
  holdFinalPay: boolean("hold_final_pay").notNull().default(false),
  exitRecordedBy: text("exit_recorded_by"),
  exitRecordedAt: timestamp("exit_recorded_at", { withTimezone: true }),
  dateOfBirth: date("date_of_birth"),
  gender: text("gender"),
  fatherOrSpouseName: text("father_or_spouse_name"),
  /** Current (where they live now) address. */
  address: text("address"),
  permanentAddress: text("permanent_address"),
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
  medical: integer("medical").notNull().default(0),
  conveyance: integer("conveyance").notNull().default(0),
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
  /** Legacy single role, kept in step with `roles` for older deployments sharing this DB. */
  role: roleEnum("role").notNull(),
  /** admin | hr | manager | staff; a user can hold several. See src/lib/permissions.ts. */
  roles: text("roles").array().notNull().default(sql`'{}'::text[]`),
  name: text("name"),
  active: boolean("active").notNull().default(true),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  employeeId: integer("employee_id").references(() => employees.id, { onDelete: "set null" }),
  /** Set when HR gives a first or reset password: they must pick their own before using the app. */
  mustChangePassword: boolean("must_change_password").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Employees a manager looks after (leave approvals, team attendance). */
export const managerTeam = pgTable(
  "manager_team",
  {
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    employeeId: integer("employee_id").notNull().references(() => employees.id, { onDelete: "cascade" }),
  },
  (t) => [uniqueIndex("manager_team_user_employee").on(t.userId, t.employeeId), index("manager_team_employee").on(t.employeeId)],
);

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
    medical: integer("medical").notNull().default(0),
    conveyance: integer("conveyance").notNull().default(0),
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
  /** A raised PF wage ceiling and the date it starts (e.g. ₹25,000 from 17 Sep 2026). */
  pfNewWageCeiling: integer("pf_new_wage_ceiling"),
  pfNewCeilingFrom: date("pf_new_ceiling_from"),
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
  /** Short permissions (a few hours away) allowed per employee per month; 0 = no limit. */
  permissionsPerMonth: integer("permissions_per_month").notNull().default(2),
  /** Longest single permission, in minutes; 0 = no limit. */
  permissionMaxMinutes: integer("permission_max_minutes").notNull().default(120),
  /**
   * Last day of the attendance period used for a month's pay. 0 = the calendar
   * month; 25 = from the 26th of the previous month to the 25th of this month.
   */
  attendanceCutoffDay: integer("attendance_cutoff_day").notNull().default(0),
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

/** Holidays that apply to one office only (regional festivals), on top of company-wide ones. */
export const officeHolidays = pgTable(
  "office_holidays",
  {
    id: serial("id").primaryKey(),
    officeId: integer("office_id").notNull().references(() => offices.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    name: text("name").notNull(),
  },
  (t) => [uniqueIndex("office_holidays_office_date").on(t.officeId, t.date)],
);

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
  /** For a half day: "first" (morning) or "second" (afternoon). Null on older requests. */
  halfDayPart: text("half_day_part"),
  days: doublePrecision("days").notNull(),
  reason: text("reason"),
  status: leaveStatusEnum("status").notNull().default("pending"),
  decidedBy: integer("decided_by").references(() => users.id, { onDelete: "set null" }),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  /** Remark from whoever approved, rejected or cancelled it; the employee sees it. */
  decisionNote: text("decision_note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** A few hours away during a working day (late arrival, early leaving, an errand). Paid; no leave balance used. */
export const permissionRequests = pgTable("permission_requests", {
  id: serial("id").primaryKey(),
  employeeId: integer("employee_id").notNull().references(() => employees.id, { onDelete: "cascade" }),
  date: date("date").notNull(),
  /** "HH:MM", 24-hour, India time. */
  startTime: text("start_time").notNull(),
  endTime: text("end_time").notNull(),
  minutes: integer("minutes").notNull(),
  reason: text("reason"),
  status: leaveStatusEnum("status").notNull().default("pending"),
  decidedBy: integer("decided_by").references(() => users.id, { onDelete: "set null" }),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  /** Remark from whoever approved, rejected or cancelled it; the employee sees it. */
  decisionNote: text("decision_note"),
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
export type Office = typeof offices.$inferSelect;
export type NewEmployee = typeof employees.$inferInsert;
export type Payslip = typeof payslips.$inferSelect;
export type PayrollRun = typeof payrollRuns.$inferSelect;
export type User = typeof users.$inferSelect;
export type LeaveType = typeof leaveTypes.$inferSelect;
export type LeaveRequest = typeof leaveRequests.$inferSelect;
export type PermissionRequest = typeof permissionRequests.$inferSelect;
export type Holiday = typeof holidays.$inferSelect;
export type StatutorySettings = typeof statutorySettings.$inferSelect;
export type TaxYear = typeof taxYears.$inferSelect;

/* ───────────────────────────── Hiring (ATS) ───────────────────────────── */

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

export const jobStatusEnum = pgEnum("job_status", ["draft", "open", "on_hold", "closed"]);
export const stageKindEnum = pgEnum("stage_kind", ["active", "hired", "rejected"]);
export const applicationStatusEnum = pgEnum("application_status", ["active", "hired", "rejected", "withdrawn"]);
export const interviewModeEnum = pgEnum("interview_mode", ["in_person", "phone", "video"]);
export const interviewStatusEnum = pgEnum("interview_status", ["scheduled", "completed", "cancelled", "no_show"]);
export const offerStatusEnum = pgEnum("offer_status", ["draft", "sent", "accepted", "declined", "withdrawn"]);

/** Pipeline columns shared by every job. HR can rename, add and reorder them. */
export const hiringStages = pgTable("hiring_stages", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  position: integer("position").notNull(),
  /** "hired" and "rejected" stages close the application. */
  kind: stageKindEnum("kind").notNull().default("active"),
});

/** Where candidates come from (Naukri, LinkedIn, referral…). Editable by HR. */
export const candidateSources = pgTable("candidate_sources", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  active: boolean("active").notNull().default(true),
});

export const jobOpenings = pgTable("job_openings", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  department: text("department"),
  location: text("location"),
  category: staffCategoryEnum("category").notNull().default("office_staff"),
  employmentType: text("employment_type").notNull().default("Full time"),
  openings: integer("openings").notNull().default(1),
  experienceMin: doublePrecision("experience_min"),
  experienceMax: doublePrecision("experience_max"),
  salaryMin: integer("salary_min"),
  salaryMax: integer("salary_max"),
  description: text("description"),
  skills: text("skills").array().notNull().default(sql`'{}'::text[]`),
  hiringManager: text("hiring_manager"),
  /** What interviewers score (1-5 each) on this job, e.g. Communication, Cooking. */
  scorecard: text("scorecard").array().notNull().default(sql`'{}'::text[]`),
  status: jobStatusEnum("status").notNull().default("open"),
  /** Show on the public careers page with an apply form. */
  publicApply: boolean("public_apply").notNull().default(false),
  targetDate: date("target_date"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  closedAt: timestamp("closed_at", { withTimezone: true }),
});

export const candidates = pgTable("candidates", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email"),
  phone: text("phone"),
  /** Lower-cased email and last 10 digits of the phone, used to find duplicates. */
  emailKey: text("email_key"),
  phoneKey: text("phone_key"),
  location: text("location"),
  currentCompany: text("current_company"),
  currentTitle: text("current_title"),
  experienceYears: doublePrecision("experience_years"),
  currentCtc: integer("current_ctc"),
  expectedCtc: integer("expected_ctc"),
  noticeDays: integer("notice_days"),
  skills: text("skills").array().notNull().default(sql`'{}'::text[]`),
  tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
  source: text("source"),
  sourceDetail: text("source_detail"),
  /** Overall rating 1-5 given by HR. */
  rating: integer("rating"),
  linkedinUrl: text("linkedin_url"),
  /** Plain text pulled out of the CV, for search. */
  resumeText: text("resume_text"),
  employeeId: integer("employee_id").references(() => employees.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("candidates_email_key").on(t.emailKey), index("candidates_phone_key").on(t.phoneKey)]);

export const candidateFiles = pgTable("candidate_files", {
  id: serial("id").primaryKey(),
  candidateId: integer("candidate_id").notNull().references(() => candidates.id, { onDelete: "cascade" }),
  fileName: text("file_name").notNull(),
  mimeType: text("mime_type").notNull(),
  size: integer("size").notNull(),
  sha256: text("sha256").notNull(),
  data: bytea("data").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const applications = pgTable(
  "applications",
  {
    id: serial("id").primaryKey(),
    candidateId: integer("candidate_id").notNull().references(() => candidates.id, { onDelete: "cascade" }),
    jobId: integer("job_id").notNull().references(() => jobOpenings.id, { onDelete: "cascade" }),
    stageId: integer("stage_id").notNull().references(() => hiringStages.id),
    status: applicationStatusEnum("status").notNull().default("active"),
    source: text("source"),
    rejectReason: text("reject_reason"),
    appliedAt: timestamp("applied_at", { withTimezone: true }).notNull().defaultNow(),
    stageChangedAt: timestamp("stage_changed_at", { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("applications_candidate_job").on(t.candidateId, t.jobId)],
);

/** Timeline of everything that happened to a candidate: stage moves, notes, emails. */
export const candidateEvents = pgTable("candidate_events", {
  id: serial("id").primaryKey(),
  candidateId: integer("candidate_id").notNull().references(() => candidates.id, { onDelete: "cascade" }),
  applicationId: integer("application_id").references(() => applications.id, { onDelete: "cascade" }),
  /** stage | note | email | interview | offer | created | merged */
  type: text("type").notNull(),
  fromStageId: integer("from_stage_id"),
  toStageId: integer("to_stage_id"),
  text: text("text"),
  userEmail: text("user_email"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const interviews = pgTable("interviews", {
  id: serial("id").primaryKey(),
  applicationId: integer("application_id").notNull().references(() => applications.id, { onDelete: "cascade" }),
  round: text("round").notNull().default("Interview"),
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
  durationMin: integer("duration_min").notNull().default(30),
  mode: interviewModeEnum("mode").notNull().default("in_person"),
  location: text("location"),
  interviewers: text("interviewers"),
  /** Logins on the interview panel; they see it under My interviews and can give feedback. */
  panelUserIds: integer("panel_user_ids").array().notNull().default(sql`'{}'::int[]`),
  status: interviewStatusEnum("status").notNull().default("scheduled"),
  rating: integer("rating"),
  /** strong_yes | yes | no | strong_no */
  recommendation: text("recommendation"),
  feedback: text("feedback"),
  /** When HR last sent the candidate or panel a reminder (sent by hand until email is set up). */
  remindedAt: timestamp("reminded_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** One panel member's (or HR's) view of an interview. Several per interview, one per person. */
export const interviewFeedback = pgTable(
  "interview_feedback",
  {
    id: serial("id").primaryKey(),
    interviewId: integer("interview_id").notNull().references(() => interviews.id, { onDelete: "cascade" }),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    /** Name shown with the feedback, kept even if the login is later removed. */
    authorName: text("author_name").notNull(),
    rating: integer("rating"),
    /** strong_yes | yes | no | strong_no */
    recommendation: text("recommendation"),
    comments: text("comments"),
    /** Scorecard: criterion -> 1-5. */
    scores: jsonb("scores").$type<Record<string, number>>().notNull().default(sql`'{}'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("interview_feedback_interview_user").on(t.interviewId, t.userId)],
);

/** Hiring to-dos: call back, collect documents, chase feedback. Optional link to a candidate. */
export const hiringTasks = pgTable("hiring_tasks", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  notes: text("notes"),
  dueDate: date("due_date"),
  assigneeUserId: integer("assignee_user_id").references(() => users.id, { onDelete: "set null" }),
  candidateId: integer("candidate_id").references(() => candidates.id, { onDelete: "cascade" }),
  createdBy: text("created_by"),
  doneAt: timestamp("done_at", { withTimezone: true }),
  doneBy: text("done_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("hiring_tasks_assignee").on(t.assigneeUserId), index("hiring_tasks_candidate").on(t.candidateId)]);

/** Joining documents collected from a selected candidate before they become an employee. */
export const candidateDocuments = pgTable("candidate_documents", {
  id: serial("id").primaryKey(),
  candidateId: integer("candidate_id").notNull().references(() => candidates.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }),
  receivedBy: text("received_by"),
  note: text("note"),
  fileName: text("file_name"),
  mimeType: text("mime_type"),
  size: integer("size"),
  data: bytea("data"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("candidate_documents_candidate").on(t.candidateId)]);

export const offers = pgTable("offers", {
  id: serial("id").primaryKey(),
  applicationId: integer("application_id").notNull().references(() => applications.id, { onDelete: "cascade" }),
  designation: text("designation").notNull(),
  /** Annual CTC in whole rupees. */
  ctcAnnual: integer("ctc_annual").notNull(),
  joiningDate: date("joining_date"),
  expiresOn: date("expires_on"),
  status: offerStatusEnum("status").notNull().default("draft"),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  respondedAt: timestamp("responded_at", { withTimezone: true }),
});

export const emailTemplates = pgTable("email_templates", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type HiringStage = typeof hiringStages.$inferSelect;
export type JobOpening = typeof jobOpenings.$inferSelect;
export type Candidate = typeof candidates.$inferSelect;
export type Application = typeof applications.$inferSelect;
export type Interview = typeof interviews.$inferSelect;
export type Offer = typeof offers.$inferSelect;
export type EmailTemplate = typeof emailTemplates.$inferSelect;
export type InterviewFeedback = typeof interviewFeedback.$inferSelect;
export type HiringTask = typeof hiringTasks.$inferSelect;
export type CandidateDocument = typeof candidateDocuments.$inferSelect;

// ---- Secret Santa ----------------------------------------------------------
// Employees take part through a private personal link (no login). HR runs the
// event but never sees who gives to whom.

export type SantaIdea = { title: string; link?: string; note?: string };

export const santaEvents = pgTable("santa_events", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  instructions: text("instructions"),
  /** Whole rupees. */
  budgetMin: integer("budget_min"),
  budgetMax: integer("budget_max").notNull(),
  /** office | remote | hybrid */
  format: text("format").notNull().default("office"),
  place: text("place"),
  rsvpDeadline: timestamp("rsvp_deadline", { withTimezone: true }),
  exchangeAt: timestamp("exchange_at", { withTimezone: true }),
  /** open | drawn | closed | cancelled */
  status: text("status").notNull().default("open"),
  /** off | prefer | require, see src/lib/santa/draw.ts */
  ruleDepartment: text("rule_department").notNull().default("prefer"),
  ruleManager: text("rule_manager").notNull().default("off"),
  ruleMutual: text("rule_mutual").notNull().default("prefer"),
  /** Try not to repeat pairs from this earlier event. */
  avoidEventId: integer("avoid_event_id"),
  /** Show the recipient's department on the gift tag (helps with namesakes). */
  showDepartment: boolean("show_department").notNull().default(true),
  /** Simple mode: everyone on the list is in; no replies, wishlists or gift tracking. */
  simpleMode: boolean("simple_mode").notNull().default(false),
  /** Short note HR adds to the draw-ready message, e.g. unmet preferences. */
  drawSummary: text("draw_summary"),
  drawnAt: timestamp("drawn_at", { withTimezone: true }),
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const santaParticipants = pgTable(
  "santa_participants",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id").notNull().references(() => santaEvents.id, { onDelete: "cascade" }),
    employeeId: integer("employee_id").references(() => employees.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    department: text("department"),
    /** Random key behind the personal link; changing it turns off the old link. */
    linkKey: text("link_key").notNull(),
    linkSentAt: timestamp("link_sent_at", { withTimezone: true }),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    /** pending | joined | declined */
    rsvp: text("rsvp").notNull().default("pending"),
    rsvpAt: timestamp("rsvp_at", { withTimezone: true }),
    wishlist: jsonb("wishlist").$type<SantaIdea[]>().notNull().default([]),
    likes: text("likes"),
    avoid: text("avoid"),
    dietary: text("dietary"),
    deliveryNote: text("delivery_note"),
    wishlistAt: timestamp("wishlist_at", { withTimezone: true }),
    /** Set when someone picked this name on the shared event link and chose a PIN. */
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    pinHash: text("pin_hash"),
    pinFails: integer("pin_fails").notNull().default(0),
    /** Email typed when picking the name on the shared link (checked against the employee record when HR has one). */
    claimEmail: text("claim_email"),
    /** Email HR expects for this person on the shared link. Checked before the employee record's email. */
    email: text("email"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("santa_participants_event_employee").on(t.eventId, t.employeeId), index("santa_participants_event").on(t.eventId)],
);

export const santaExclusions = pgTable("santa_exclusions", {
  id: serial("id").primaryKey(),
  eventId: integer("event_id").notNull().references(() => santaEvents.id, { onDelete: "cascade" }),
  fromId: integer("from_id").notNull().references(() => santaParticipants.id, { onDelete: "cascade" }),
  toId: integer("to_id").notNull().references(() => santaParticipants.id, { onDelete: "cascade" }),
  bothWays: boolean("both_ways").notNull().default(true),
});

export const santaAssignments = pgTable(
  "santa_assignments",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id").notNull().references(() => santaEvents.id, { onDelete: "cascade" }),
    giverId: integer("giver_id").notNull().references(() => santaParticipants.id, { onDelete: "cascade" }),
    recipientId: integer("recipient_id").notNull().references(() => santaParticipants.id, { onDelete: "cascade" }),
    /** Replaced pairings are kept inactive until the event is deleted. */
    active: boolean("active").notNull().default(true),
    openedAt: timestamp("opened_at", { withTimezone: true }),
    /** none | purchased | handed_over */
    giftStatus: text("gift_status").notNull().default("none"),
    giftAt: timestamp("gift_at", { withTimezone: true }),
    receivedAt: timestamp("received_at", { withTimezone: true }),
    /** Set when a change after the draw gave this Santa a new person. */
    changedAt: timestamp("changed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("santa_assignments_active_giver").on(t.eventId, t.giverId).where(sql`${t.active}`),
    uniqueIndex("santa_assignments_active_recipient").on(t.eventId, t.recipientId).where(sql`${t.active}`),
  ],
);

export type SantaEvent = typeof santaEvents.$inferSelect;
export type SantaParticipant = typeof santaParticipants.$inferSelect;
export type SantaAssignment = typeof santaAssignments.$inferSelect;

/**
 * Professional Tax slabs per state. For a month's gross, the slab with the
 * highest `fromGross` at or below it applies. A state with one slab from 0
 * at ₹0 has no PT. Staff in an office whose state has no slabs here fall
 * back to the PT rates under Statutory rates (Karnataka's).
 */
export const ptSlabs = pgTable(
  "pt_slabs",
  {
    id: serial("id").primaryKey(),
    state: text("state").notNull(),
    fromGross: integer("from_gross").notNull(),
    monthly: integer("monthly").notNull(),
    february: integer("february").notNull(),
  },
  (t) => [uniqueIndex("pt_slabs_state_from").on(t.state, t.fromGross)],
);
export type PtSlabRow = typeof ptSlabs.$inferSelect;

/** Files kept on an employee's record: ID proofs, letters, certificates. */
export const employeeDocuments = pgTable(
  "employee_documents",
  {
    id: serial("id").primaryKey(),
    employeeId: integer("employee_id").notNull().references(() => employees.id, { onDelete: "cascade" }),
    /** aadhaar | pan | photo | bank_proof | education | offer_letter | appointment_letter | experience_letter | relieving_letter | other */
    kind: text("kind").notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    size: integer("size").notNull(),
    data: bytea("data").notNull(),
    note: text("note"),
    uploadedBy: text("uploaded_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("employee_documents_employee").on(t.employeeId)],
);
export type EmployeeDocument = typeof employeeDocuments.$inferSelect;

/** Full and final settlement for someone who has left. One per employee. */
export const finalSettlements = pgTable("final_settlements", {
  id: serial("id").primaryKey(),
  employeeId: integer("employee_id").notNull().unique().references(() => employees.id, { onDelete: "cascade" }),
  /** draft | final */
  status: text("status").notNull().default("draft"),
  salaryDays: doublePrecision("salary_days").notNull().default(0),
  salaryAmount: integer("salary_amount").notNull().default(0),
  leaveDays: doublePrecision("leave_days").notNull().default(0),
  leaveRate: integer("leave_rate").notNull().default(0),
  gratuity: integer("gratuity").notNull().default(0),
  otherEarnings: integer("other_earnings").notNull().default(0),
  otherEarningsNote: text("other_earnings_note"),
  noticeDays: doublePrecision("notice_days").notNull().default(0),
  noticeRate: integer("notice_rate").notNull().default(0),
  advanceRecovery: integer("advance_recovery").notNull().default(0),
  otherDeductions: integer("other_deductions").notNull().default(0),
  otherDeductionsNote: text("other_deductions_note"),
  remarks: text("remarks"),
  preparedBy: text("prepared_by"),
  finalizedAt: timestamp("finalized_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
export type FinalSettlement = typeof finalSettlements.$inferSelect;

/* ───────────────────────────── Email ───────────────────────────── */

/**
 * Every email the app sends. Rows are written in the same transaction as the
 * change they are about, then delivered; see src/lib/mail/outbox.ts.
 */
export const emailOutbox = pgTable(
  "email_outbox",
  {
    id: serial("id").primaryKey(),
    /** leave | permission | report_daily | report_weekly | report_monthly | test | other modules' own kinds */
    kind: text("kind").notNull(),
    /** Set when the same email must never be queued twice, e.g. one daily report per person per day. */
    dedupeKey: text("dedupe_key").unique(),
    /** Null when the person has no email address on record. */
    toEmail: text("to_email"),
    toName: text("to_name"),
    employeeId: integer("employee_id").references(() => employees.id, { onDelete: "set null" }),
    subject: text("subject").notNull(),
    html: text("html").notNull(),
    textBody: text("text_body").notNull(),
    /** queued | sending | sent | failed | skipped */
    status: text("status").notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    /** When a queued email may next be tried, or when a "sending" one is presumed lost. */
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
    /** Why it failed or was skipped, in words HR can read. */
    problem: text("problem"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  (t) => [index("email_outbox_due").on(t.status, t.nextAttemptAt), index("email_outbox_created").on(t.createdAt)],
);
export type OutboxEmail = typeof emailOutbox.$inferSelect;

/** Which emails go out and when. One row (id = 1). */
export const emailSettings = pgTable("email_settings", {
  id: integer("id").primaryKey().default(1),
  /** Email the employee when their leave or permission is recorded, approved, rejected or cancelled. */
  leaveToEmployee: boolean("leave_to_employee").notNull().default(true),
  /** Email the manager and HR when someone asks for leave or a permission. */
  leaveToApprovers: boolean("leave_to_approvers").notNull().default(true),
  /** Hour of the day (India time, 0-23) from which reports go out. */
  reportHour: integer("report_hour").notNull().default(19),
  /** Day the weekly report goes out, 0 = Sunday … 6 = Saturday. It covers the seven days ending that day. */
  weeklyDay: integer("weekly_day").notNull().default(6),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
export type EmailSettings = typeof emailSettings.$inferSelect;

/** Who gets the attendance reports, and which ones. */
export const reportRecipients = pgTable("report_recipients", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name"),
  daily: boolean("daily").notNull().default(true),
  weekly: boolean("weekly").notNull().default(true),
  monthly: boolean("monthly").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export type ReportRecipient = typeof reportRecipients.$inferSelect;
