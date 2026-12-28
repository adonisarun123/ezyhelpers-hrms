-- Company events: HR announces, staff reply on a shared link. Additive and safe to run twice.
CREATE TABLE IF NOT EXISTS "company_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"details" text,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"place" text,
	"replies_close_at" timestamp with time zone,
	"choices" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"allow_multiple" boolean DEFAULT false NOT NULL,
	"comment_prompt" text,
	"office_id" integer CONSTRAINT "company_events_office_id_offices_id_fk" REFERENCES "public"."offices"("id") ON DELETE set null,
	"status" text DEFAULT 'open' NOT NULL,
	"link_key" text NOT NULL,
	"created_by" integer CONSTRAINT "company_events_created_by_users_id_fk" REFERENCES "public"."users"("id") ON DELETE set null,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "company_event_responses" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" integer NOT NULL CONSTRAINT "company_event_responses_event_id_company_events_id_fk" REFERENCES "public"."company_events"("id") ON DELETE cascade,
	"employee_id" integer CONSTRAINT "company_event_responses_employee_id_employees_id_fk" REFERENCES "public"."employees"("id") ON DELETE set null,
	"name" text NOT NULL,
	"choice_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"comment" text,
	"device_hash" text,
	"source" text DEFAULT 'link' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "company_event_responses_event_employee" ON "company_event_responses" USING btree ("event_id","employee_id");
