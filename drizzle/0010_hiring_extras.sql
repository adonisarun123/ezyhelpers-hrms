-- Written to be safe to run twice: previews and production share one database.
CREATE TABLE IF NOT EXISTS "candidate_documents" (
	"id" serial PRIMARY KEY NOT NULL,
	"candidate_id" integer NOT NULL,
	"name" text NOT NULL,
	"received_at" timestamp with time zone,
	"received_by" text,
	"note" text,
	"file_name" text,
	"mime_type" text,
	"size" integer,
	"data" "bytea",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "hiring_tasks" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"notes" text,
	"due_date" date,
	"assignee_user_id" integer,
	"candidate_id" integer,
	"created_by" text,
	"done_at" timestamp with time zone,
	"done_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "interview_feedback" (
	"id" serial PRIMARY KEY NOT NULL,
	"interview_id" integer NOT NULL,
	"user_id" integer,
	"author_name" text NOT NULL,
	"rating" integer,
	"recommendation" text,
	"comments" text,
	"scores" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "interviews" ADD COLUMN IF NOT EXISTS "reminded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "job_openings" ADD COLUMN IF NOT EXISTS "scorecard" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "candidate_documents" ADD CONSTRAINT "candidate_documents_candidate_id_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidates"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "hiring_tasks" ADD CONSTRAINT "hiring_tasks_assignee_user_id_users_id_fk" FOREIGN KEY ("assignee_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "hiring_tasks" ADD CONSTRAINT "hiring_tasks_candidate_id_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidates"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "interview_feedback" ADD CONSTRAINT "interview_feedback_interview_id_interviews_id_fk" FOREIGN KEY ("interview_id") REFERENCES "public"."interviews"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "interview_feedback" ADD CONSTRAINT "interview_feedback_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "candidate_documents_candidate" ON "candidate_documents" USING btree ("candidate_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "hiring_tasks_assignee" ON "hiring_tasks" USING btree ("assignee_user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "hiring_tasks_candidate" ON "hiring_tasks" USING btree ("candidate_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "interview_feedback_interview_user" ON "interview_feedback" USING btree ("interview_id","user_id");--> statement-breakpoint
-- Feedback saved before this change (one per interview) becomes a feedback row, so nothing is lost.
INSERT INTO "interview_feedback" ("interview_id", "user_id", "author_name", "rating", "recommendation", "comments")
SELECT i."id", NULL, 'Earlier feedback', i."rating", i."recommendation", i."feedback"
FROM "interviews" i
WHERE (i."rating" IS NOT NULL OR i."recommendation" IS NOT NULL OR i."feedback" IS NOT NULL)
  AND NOT EXISTS (SELECT 1 FROM "interview_feedback" f WHERE f."interview_id" = i."id" AND f."user_id" IS NULL AND f."author_name" = 'Earlier feedback');
