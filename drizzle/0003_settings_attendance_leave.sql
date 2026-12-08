CREATE TYPE "public"."attendance_status" AS ENUM('present', 'absent', 'half_day');--> statement-breakpoint
CREATE TYPE "public"."leave_status" AS ENUM('pending', 'approved', 'rejected', 'cancelled');--> statement-breakpoint
CREATE TABLE "attendance" (
	"id" serial PRIMARY KEY NOT NULL,
	"employee_id" integer NOT NULL,
	"date" date NOT NULL,
	"status" "attendance_status" NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "holidays" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "holidays_date_unique" UNIQUE("date")
);
--> statement-breakpoint
CREATE TABLE "leave_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"employee_id" integer NOT NULL,
	"leave_type_id" integer NOT NULL,
	"from_date" date NOT NULL,
	"to_date" date NOT NULL,
	"half_day" boolean DEFAULT false NOT NULL,
	"days" double precision NOT NULL,
	"reason" text,
	"status" "leave_status" DEFAULT 'pending' NOT NULL,
	"decided_by" integer,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leave_types" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"paid" boolean DEFAULT true NOT NULL,
	"annual_quota" double precision DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "leave_types_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "statutory_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"pf_employee_pct" double precision,
	"pf_employer_pct" double precision,
	"pf_eps_pct" double precision,
	"pf_wage_ceiling" integer,
	"pf_edli_pct" double precision,
	"pf_admin_pct" double precision,
	"pf_eps_age_limit" integer,
	"esi_wage_limit" integer,
	"esi_employee_pct" double precision,
	"esi_employer_pct" double precision,
	"pt_threshold" integer,
	"pt_monthly" integer,
	"pt_february" integer,
	"weekly_off" integer[] DEFAULT '{0}'::integer[] NOT NULL,
	"verified_by" text,
	"verified_on" date,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tax_years" (
	"fy_start" integer PRIMARY KEY NOT NULL,
	"standard_deduction" integer NOT NULL,
	"rebate_income_limit" integer NOT NULL,
	"rebate_max" integer NOT NULL,
	"cess_pct" double precision NOT NULL,
	"surcharge_threshold" integer NOT NULL,
	"slabs" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "payslips" ALTER COLUMN "lop_days" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "payslips" ALTER COLUMN "paid_days" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "payslips" ADD COLUMN "eps_wage" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "payslips" ADD COLUMN "edli_wage" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_leave_type_id_leave_types_id_fk" FOREIGN KEY ("leave_type_id") REFERENCES "public"."leave_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_employee_date" ON "attendance" USING btree ("employee_id","date");--> statement-breakpoint
INSERT INTO "statutory_settings" ("id") VALUES (1) ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "leave_types" ("code", "name", "paid", "annual_quota") VALUES
  ('CL', 'Casual Leave', true, 0),
  ('SL', 'Sick Leave', true, 0),
  ('EL', 'Earned Leave', true, 0),
  ('LWP', 'Leave Without Pay', false, 0)
ON CONFLICT DO NOTHING;
