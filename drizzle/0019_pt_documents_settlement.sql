CREATE TABLE IF NOT EXISTS "employee_documents" (
	"id" serial PRIMARY KEY NOT NULL,
	"employee_id" integer NOT NULL,
	"kind" text NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size" integer NOT NULL,
	"data" "bytea" NOT NULL,
	"note" text,
	"uploaded_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "final_settlements" (
	"id" serial PRIMARY KEY NOT NULL,
	"employee_id" integer NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"salary_days" double precision DEFAULT 0 NOT NULL,
	"salary_amount" integer DEFAULT 0 NOT NULL,
	"leave_days" double precision DEFAULT 0 NOT NULL,
	"leave_rate" integer DEFAULT 0 NOT NULL,
	"gratuity" integer DEFAULT 0 NOT NULL,
	"other_earnings" integer DEFAULT 0 NOT NULL,
	"other_earnings_note" text,
	"notice_days" double precision DEFAULT 0 NOT NULL,
	"notice_rate" integer DEFAULT 0 NOT NULL,
	"advance_recovery" integer DEFAULT 0 NOT NULL,
	"other_deductions" integer DEFAULT 0 NOT NULL,
	"other_deductions_note" text,
	"remarks" text,
	"prepared_by" text,
	"finalized_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "final_settlements_employee_id_unique" UNIQUE("employee_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pt_slabs" (
	"id" serial PRIMARY KEY NOT NULL,
	"state" text NOT NULL,
	"from_gross" integer NOT NULL,
	"monthly" integer NOT NULL,
	"february" integer NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "employee_documents" ADD CONSTRAINT "employee_documents_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "final_settlements" ADD CONSTRAINT "final_settlements_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "employee_documents_employee" ON "employee_documents" USING btree ("employee_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "pt_slabs_state_from" ON "pt_slabs" USING btree ("state","from_gross");--> statement-breakpoint
-- HR's sheet gives 6 Casual and 6 Sick leave days a year. Only fills quotas nobody has set yet.
UPDATE "leave_types" SET "annual_quota" = 6 WHERE "code" IN ('CL', 'SL') AND "annual_quota" = 0;