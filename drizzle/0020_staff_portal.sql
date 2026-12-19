-- Staff self-service: remarks on leave/permission decisions, and a forced password change after HR sets one.
-- Written to be safe to run twice: previews and production share one database.
ALTER TABLE "leave_requests" ADD COLUMN IF NOT EXISTS "decision_note" text;--> statement-breakpoint
ALTER TABLE "permission_requests" ADD COLUMN IF NOT EXISTS "decision_note" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "must_change_password" boolean DEFAULT false NOT NULL;
