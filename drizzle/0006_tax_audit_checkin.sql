CREATE TYPE "public"."declaration_status" AS ENUM('submitted', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."tax_regime" AS ENUM('new', 'old');--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" integer,
	"actor" text NOT NULL,
	"action" text NOT NULL,
	"entity" text NOT NULL,
	"entity_id" text,
	"summary" text NOT NULL,
	"details" jsonb
);
--> statement-breakpoint
CREATE TABLE "tax_declarations" (
	"id" serial PRIMARY KEY NOT NULL,
	"employee_id" integer NOT NULL,
	"fy_start" integer NOT NULL,
	"regime" "tax_regime" DEFAULT 'new' NOT NULL,
	"rent_monthly" integer DEFAULT 0 NOT NULL,
	"metro_city" boolean DEFAULT false NOT NULL,
	"landlord_pan" text,
	"sec_80c" integer DEFAULT 0 NOT NULL,
	"sec_80d" integer DEFAULT 0 NOT NULL,
	"home_loan_interest" integer DEFAULT 0 NOT NULL,
	"nps_80ccd1b" integer DEFAULT 0 NOT NULL,
	"employee_note" text,
	"status" "declaration_status" DEFAULT 'submitted' NOT NULL,
	"hr_note" text,
	"decided_by" integer,
	"decided_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "attendance" ADD COLUMN "check_in_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "attendance" ADD COLUMN "check_out_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payroll_runs" ADD COLUMN "tds_bsr_code" text;--> statement-breakpoint
ALTER TABLE "payroll_runs" ADD COLUMN "tds_challan_serial" text;--> statement-breakpoint
ALTER TABLE "payroll_runs" ADD COLUMN "tds_deposit_date" date;--> statement-breakpoint
ALTER TABLE "payslips" ADD COLUMN "tax_regime" "tax_regime" DEFAULT 'new' NOT NULL;--> statement-breakpoint
ALTER TABLE "statutory_settings" ADD COLUMN "employer_name" text;--> statement-breakpoint
ALTER TABLE "statutory_settings" ADD COLUMN "employer_address" text;--> statement-breakpoint
ALTER TABLE "statutory_settings" ADD COLUMN "employer_tan" text;--> statement-breakpoint
ALTER TABLE "statutory_settings" ADD COLUMN "employer_pan" text;--> statement-breakpoint
ALTER TABLE "statutory_settings" ADD COLUMN "responsible_person" text;--> statement-breakpoint
ALTER TABLE "statutory_settings" ADD COLUMN "responsible_designation" text;--> statement-breakpoint
ALTER TABLE "tax_years" ADD COLUMN "old_regime" jsonb;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_declarations" ADD CONSTRAINT "tax_declarations_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_declarations" ADD CONSTRAINT "tax_declarations_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tax_declarations_employee_fy" ON "tax_declarations" USING btree ("employee_id","fy_start");