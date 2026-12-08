CREATE TYPE "public"."employee_status" AS ENUM('active', 'exited');--> statement-breakpoint
CREATE TYPE "public"."esi_mode" AS ENUM('auto', 'yes', 'no');--> statement-breakpoint
CREATE TYPE "public"."payroll_status" AS ENUM('on_payroll', 'off_payroll');--> statement-breakpoint
CREATE TYPE "public"."role" AS ENUM('hr_admin', 'employee');--> statement-breakpoint
CREATE TYPE "public"."run_status" AS ENUM('draft', 'finalized');--> statement-breakpoint
CREATE TYPE "public"."staff_category" AS ENUM('office_staff', 'field_helper');--> statement-breakpoint
CREATE TABLE "employees" (
	"id" serial PRIMARY KEY NOT NULL,
	"emp_code" text NOT NULL,
	"name" text NOT NULL,
	"email" text,
	"phone" text,
	"category" "staff_category" NOT NULL,
	"payroll_status" "payroll_status" NOT NULL,
	"status" "employee_status" DEFAULT 'active' NOT NULL,
	"designation" text,
	"department" text,
	"date_of_joining" date,
	"date_of_exit" date,
	"date_of_birth" date,
	"pan" text,
	"uan" text,
	"esi_number" text,
	"bank_account" text,
	"bank_ifsc" text,
	"basic" integer DEFAULT 0 NOT NULL,
	"hra" integer DEFAULT 0 NOT NULL,
	"special" integer DEFAULT 0 NOT NULL,
	"pf_applicable" boolean DEFAULT true NOT NULL,
	"esi_mode" "esi_mode" DEFAULT 'auto' NOT NULL,
	"pt_applicable" boolean DEFAULT true NOT NULL,
	"tds_applicable" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "employees_emp_code_unique" UNIQUE("emp_code")
);
--> statement-breakpoint
CREATE TABLE "payroll_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"year" integer NOT NULL,
	"month" integer NOT NULL,
	"status" "run_status" DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finalized_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "payslips" (
	"id" serial PRIMARY KEY NOT NULL,
	"run_id" integer NOT NULL,
	"employee_id" integer NOT NULL,
	"emp_code" text NOT NULL,
	"name" text NOT NULL,
	"designation" text,
	"category" "staff_category" NOT NULL,
	"pan" text,
	"uan" text,
	"esi_number" text,
	"bank_account" text,
	"days_in_month" integer NOT NULL,
	"lop_days" integer DEFAULT 0 NOT NULL,
	"paid_days" integer NOT NULL,
	"basic" integer NOT NULL,
	"hra" integer NOT NULL,
	"special" integer NOT NULL,
	"gross" integer NOT NULL,
	"pf_wage" integer NOT NULL,
	"pf_employee" integer NOT NULL,
	"pf_employer_eps" integer NOT NULL,
	"pf_employer_epf" integer NOT NULL,
	"edli" integer NOT NULL,
	"pf_admin" integer NOT NULL,
	"esi_wage" integer NOT NULL,
	"esi_employee" integer NOT NULL,
	"esi_employer" integer NOT NULL,
	"pt" integer NOT NULL,
	"tds" integer NOT NULL,
	"total_deductions" integer NOT NULL,
	"net" integer NOT NULL,
	"employer_cost" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" "role" NOT NULL,
	"employee_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "payslips" ADD CONSTRAINT "payslips_run_id_payroll_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."payroll_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payslips" ADD CONSTRAINT "payslips_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payroll_runs_period" ON "payroll_runs" USING btree ("year","month");--> statement-breakpoint
CREATE UNIQUE INDEX "payslips_run_employee" ON "payslips" USING btree ("run_id","employee_id");