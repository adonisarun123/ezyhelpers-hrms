ALTER TABLE "employees" ADD COLUMN "opening_fy" integer;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "opening_gross" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "opening_tds" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_runs" ADD COLUMN "warnings" text;