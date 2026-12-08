CREATE TABLE "manager_team" (
	"user_id" integer NOT NULL,
	"employee_id" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "roles" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "name" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "last_login_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "manager_team" ADD CONSTRAINT "manager_team_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manager_team" ADD CONSTRAINT "manager_team_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "manager_team_user_employee" ON "manager_team" USING btree ("user_id","employee_id");--> statement-breakpoint
CREATE INDEX "manager_team_employee" ON "manager_team" USING btree ("employee_id");--> statement-breakpoint
UPDATE "users" SET "roles" = CASE WHEN "role" = 'hr_admin' THEN ARRAY['admin']::text[] ELSE ARRAY['staff']::text[] END WHERE "roles" = '{}'::text[];
