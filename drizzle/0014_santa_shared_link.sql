-- Shared Secret Santa link: name claims with a PIN. Safe to run twice.
ALTER TABLE "santa_participants" ADD COLUMN IF NOT EXISTS "claimed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "santa_participants" ADD COLUMN IF NOT EXISTS "pin_hash" text;--> statement-breakpoint
ALTER TABLE "santa_participants" ADD COLUMN IF NOT EXISTS "pin_fails" integer DEFAULT 0 NOT NULL;