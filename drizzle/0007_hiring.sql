-- Written to be safe to run on a database that already has these tables
-- (an earlier preview build applied them), so every step checks first.
DO $$ BEGIN
 CREATE TYPE "public"."application_status" AS ENUM('active', 'hired', 'rejected', 'withdrawn');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 CREATE TYPE "public"."interview_mode" AS ENUM('in_person', 'phone', 'video');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 CREATE TYPE "public"."interview_status" AS ENUM('scheduled', 'completed', 'cancelled', 'no_show');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 CREATE TYPE "public"."job_status" AS ENUM('draft', 'open', 'on_hold', 'closed');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 CREATE TYPE "public"."offer_status" AS ENUM('draft', 'sent', 'accepted', 'declined', 'withdrawn');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 CREATE TYPE "public"."stage_kind" AS ENUM('active', 'hired', 'rejected');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "applications" (
	"id" serial PRIMARY KEY NOT NULL,
	"candidate_id" integer NOT NULL,
	"job_id" integer NOT NULL,
	"stage_id" integer NOT NULL,
	"status" "application_status" DEFAULT 'active' NOT NULL,
	"source" text,
	"reject_reason" text,
	"applied_at" timestamp with time zone DEFAULT now() NOT NULL,
	"stage_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "candidate_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"candidate_id" integer NOT NULL,
	"application_id" integer,
	"type" text NOT NULL,
	"from_stage_id" integer,
	"to_stage_id" integer,
	"text" text,
	"user_email" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "candidate_files" (
	"id" serial PRIMARY KEY NOT NULL,
	"candidate_id" integer NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size" integer NOT NULL,
	"sha256" text NOT NULL,
	"data" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "candidate_sources" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "candidate_sources_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "candidates" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text,
	"phone" text,
	"email_key" text,
	"phone_key" text,
	"location" text,
	"current_company" text,
	"current_title" text,
	"experience_years" double precision,
	"current_ctc" integer,
	"expected_ctc" integer,
	"notice_days" integer,
	"skills" text[] DEFAULT '{}'::text[] NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"source" text,
	"source_detail" text,
	"rating" integer,
	"linkedin_url" text,
	"resume_text" text,
	"employee_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "email_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "hiring_stages" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"position" integer NOT NULL,
	"kind" "stage_kind" DEFAULT 'active' NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "interviews" (
	"id" serial PRIMARY KEY NOT NULL,
	"application_id" integer NOT NULL,
	"round" text DEFAULT 'Interview' NOT NULL,
	"scheduled_at" timestamp with time zone NOT NULL,
	"duration_min" integer DEFAULT 30 NOT NULL,
	"mode" "interview_mode" DEFAULT 'in_person' NOT NULL,
	"location" text,
	"interviewers" text,
	"status" "interview_status" DEFAULT 'scheduled' NOT NULL,
	"rating" integer,
	"recommendation" text,
	"feedback" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "job_openings" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"department" text,
	"location" text,
	"category" "staff_category" DEFAULT 'office_staff' NOT NULL,
	"employment_type" text DEFAULT 'Full time' NOT NULL,
	"openings" integer DEFAULT 1 NOT NULL,
	"experience_min" double precision,
	"experience_max" double precision,
	"salary_min" integer,
	"salary_max" integer,
	"description" text,
	"skills" text[] DEFAULT '{}'::text[] NOT NULL,
	"hiring_manager" text,
	"status" "job_status" DEFAULT 'open' NOT NULL,
	"public_apply" boolean DEFAULT false NOT NULL,
	"target_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "offers" (
	"id" serial PRIMARY KEY NOT NULL,
	"application_id" integer NOT NULL,
	"designation" text NOT NULL,
	"ctc_annual" integer NOT NULL,
	"joining_date" date,
	"expires_on" date,
	"status" "offer_status" DEFAULT 'draft' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	"responded_at" timestamp with time zone
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "applications" ADD CONSTRAINT "applications_candidate_id_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidates"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "applications" ADD CONSTRAINT "applications_job_id_job_openings_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."job_openings"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "applications" ADD CONSTRAINT "applications_stage_id_hiring_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "public"."hiring_stages"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "candidate_events" ADD CONSTRAINT "candidate_events_candidate_id_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidates"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "candidate_events" ADD CONSTRAINT "candidate_events_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "candidate_files" ADD CONSTRAINT "candidate_files_candidate_id_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidates"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "candidates" ADD CONSTRAINT "candidates_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "interviews" ADD CONSTRAINT "interviews_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "offers" ADD CONSTRAINT "offers_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "applications_candidate_job" ON "applications" USING btree ("candidate_id","job_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "candidates_email_key" ON "candidates" USING btree ("email_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "candidates_phone_key" ON "candidates" USING btree ("phone_key");
--> statement-breakpoint
INSERT INTO "hiring_stages" ("name", "position", "kind")
SELECT v.name, v.position, v.kind::"stage_kind" FROM (VALUES
  ('Applied', 1, 'active'), ('Screening', 2, 'active'), ('Interview', 3, 'active'),
  ('Offer', 4, 'active'), ('Hired', 5, 'hired'), ('Rejected', 6, 'rejected')) AS v(name, position, kind)
WHERE NOT EXISTS (SELECT 1 FROM "hiring_stages");
--> statement-breakpoint
INSERT INTO "candidate_sources" ("name") VALUES
  ('Indeed'), ('Apna'), ('WorkIndia'), ('Naukri'), ('LinkedIn'), ('foundit'), ('Careers page'),
  ('Referral'), ('Walk-in'), ('Email'), ('Agency'), ('Other')
ON CONFLICT ("name") DO NOTHING;
--> statement-breakpoint
INSERT INTO "email_templates" ("name", "subject", "body")
SELECT v.name, v.subject, v.body FROM (VALUES
  ('Application received', 'Your application for {{job_title}}',
   E'Dear {{candidate_name}},\n\nThank you for applying for the {{job_title}} role at {{company_name}}. We are reviewing your profile and will get back to you soon.\n\nRegards,\n{{company_name}} HR'),
  ('Interview invitation', 'Interview for {{job_title}} at {{company_name}}',
   E'Dear {{candidate_name}},\n\nWe would like to invite you for an interview for the {{job_title}} role.\n\nDate: {{interview_date}}\nTime: {{interview_time}}\nWhere: {{interview_location}}\n\nPlease reply to confirm.\n\nRegards,\n{{company_name}} HR'),
  ('Offer', 'Offer for {{job_title}} at {{company_name}}',
   E'Dear {{candidate_name}},\n\nWe are happy to offer you the position of {{offer_designation}} at {{company_name}} with an annual CTC of {{offer_ctc}}. Your joining date is {{joining_date}}.\n\nPlease reply to accept.\n\nRegards,\n{{company_name}} HR'),
  ('Not selected', 'Your application for {{job_title}}',
   E'Dear {{candidate_name}},\n\nThank you for your interest in the {{job_title}} role at {{company_name}}. After careful review, we will not be moving forward with your application at this time. We will keep your profile for future openings.\n\nRegards,\n{{company_name}} HR')) AS v(name, subject, body)
WHERE NOT EXISTS (SELECT 1 FROM "email_templates");
