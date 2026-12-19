ALTER TABLE "employees" ADD COLUMN IF NOT EXISTS "personal_email" text;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN IF NOT EXISTS "official_phone" text;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN IF NOT EXISTS "permanent_address" text;--> statement-breakpoint
ALTER TABLE "statutory_settings" ADD COLUMN IF NOT EXISTS "attendance_cutoff_day" integer DEFAULT 0 NOT NULL;