-- Secret Santa. Written to be safe to run twice: previews and production share one database.
CREATE TABLE IF NOT EXISTS "santa_assignments" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" integer NOT NULL,
	"giver_id" integer NOT NULL,
	"recipient_id" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"opened_at" timestamp with time zone,
	"gift_status" text DEFAULT 'none' NOT NULL,
	"gift_at" timestamp with time zone,
	"received_at" timestamp with time zone,
	"changed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "santa_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"instructions" text,
	"budget_min" integer,
	"budget_max" integer NOT NULL,
	"format" text DEFAULT 'office' NOT NULL,
	"place" text,
	"rsvp_deadline" timestamp with time zone,
	"exchange_at" timestamp with time zone,
	"status" text DEFAULT 'open' NOT NULL,
	"rule_department" text DEFAULT 'prefer' NOT NULL,
	"rule_manager" text DEFAULT 'off' NOT NULL,
	"rule_mutual" text DEFAULT 'prefer' NOT NULL,
	"avoid_event_id" integer,
	"show_department" boolean DEFAULT true NOT NULL,
	"draw_summary" text,
	"drawn_at" timestamp with time zone,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "santa_exclusions" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" integer NOT NULL,
	"from_id" integer NOT NULL,
	"to_id" integer NOT NULL,
	"both_ways" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "santa_participants" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" integer NOT NULL,
	"employee_id" integer,
	"name" text NOT NULL,
	"department" text,
	"link_key" text NOT NULL,
	"link_sent_at" timestamp with time zone,
	"last_seen_at" timestamp with time zone,
	"rsvp" text DEFAULT 'pending' NOT NULL,
	"rsvp_at" timestamp with time zone,
	"wishlist" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"likes" text,
	"avoid" text,
	"dietary" text,
	"delivery_note" text,
	"wishlist_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "santa_assignments" ADD CONSTRAINT "santa_assignments_event_id_santa_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."santa_events"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "santa_assignments" ADD CONSTRAINT "santa_assignments_giver_id_santa_participants_id_fk" FOREIGN KEY ("giver_id") REFERENCES "public"."santa_participants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "santa_assignments" ADD CONSTRAINT "santa_assignments_recipient_id_santa_participants_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."santa_participants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "santa_events" ADD CONSTRAINT "santa_events_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "santa_exclusions" ADD CONSTRAINT "santa_exclusions_event_id_santa_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."santa_events"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "santa_exclusions" ADD CONSTRAINT "santa_exclusions_from_id_santa_participants_id_fk" FOREIGN KEY ("from_id") REFERENCES "public"."santa_participants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "santa_exclusions" ADD CONSTRAINT "santa_exclusions_to_id_santa_participants_id_fk" FOREIGN KEY ("to_id") REFERENCES "public"."santa_participants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "santa_participants" ADD CONSTRAINT "santa_participants_event_id_santa_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."santa_events"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "santa_participants" ADD CONSTRAINT "santa_participants_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "santa_assignments_active_giver" ON "santa_assignments" USING btree ("event_id","giver_id") WHERE "santa_assignments"."active";--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "santa_assignments_active_recipient" ON "santa_assignments" USING btree ("event_id","recipient_id") WHERE "santa_assignments"."active";--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "santa_participants_event_employee" ON "santa_participants" USING btree ("event_id","employee_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "santa_participants_event" ON "santa_participants" USING btree ("event_id");