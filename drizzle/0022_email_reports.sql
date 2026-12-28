-- Emails: outbox, settings and report recipients.
-- Written to be safe to run twice: previews and production share one database.
CREATE TABLE IF NOT EXISTS "email_outbox" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"dedupe_key" text,
	"to_email" text,
	"to_name" text,
	"employee_id" integer,
	"subject" text NOT NULL,
	"html" text NOT NULL,
	"text_body" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"problem" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	CONSTRAINT "email_outbox_dedupe_key_unique" UNIQUE("dedupe_key")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "email_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"leave_to_employee" boolean DEFAULT true NOT NULL,
	"leave_to_approvers" boolean DEFAULT true NOT NULL,
	"report_hour" integer DEFAULT 19 NOT NULL,
	"weekly_day" integer DEFAULT 6 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "report_recipients" (
	"id" serial PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"name" text,
	"daily" boolean DEFAULT true NOT NULL,
	"weekly" boolean DEFAULT true NOT NULL,
	"monthly" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "report_recipients_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "email_outbox" DROP CONSTRAINT IF EXISTS "email_outbox_employee_id_employees_id_fk";--> statement-breakpoint
ALTER TABLE "email_outbox" ADD CONSTRAINT "email_outbox_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "email_outbox_due" ON "email_outbox" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "email_outbox_created" ON "email_outbox" USING btree ("created_at");--> statement-breakpoint
-- Reports start with the current HR and Admin logins; HR edits the list in Settings. The shared admin@ login has no person behind it.
INSERT INTO "report_recipients" ("email", "name")
SELECT lower("email"), "name" FROM "users"
WHERE "active" AND "roles" && ARRAY['admin','hr']::text[] AND "email" NOT ILIKE 'admin@%'
  AND NOT EXISTS (SELECT 1 FROM "email_settings")
ON CONFLICT DO NOTHING;--> statement-breakpoint
-- This row also marks the list above as filled, so a second run never brings back someone HR removed.
INSERT INTO "email_settings" ("id") VALUES (1) ON CONFLICT DO NOTHING;
