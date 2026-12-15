CREATE TABLE "hr_celebration_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"celebration_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"rsvp" text DEFAULT 'invited' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hr_celebrations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"honoree_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"planner_id" uuid NOT NULL,
	"title" text NOT NULL,
	"when_text" text NOT NULL,
	"place" text,
	"note" text,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hr_party_asks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"honoree_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"from_employee_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hr_employees" ADD COLUMN "actual_birthday" date;--> statement-breakpoint
ALTER TABLE "hr_celebration_invites" ADD CONSTRAINT "hr_celebration_invites_celebration_id_hr_celebrations_id_fk" FOREIGN KEY ("celebration_id") REFERENCES "public"."hr_celebrations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_celebration_invites" ADD CONSTRAINT "hr_celebration_invites_employee_id_hr_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."hr_employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_celebrations" ADD CONSTRAINT "hr_celebrations_honoree_id_hr_employees_id_fk" FOREIGN KEY ("honoree_id") REFERENCES "public"."hr_employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_celebrations" ADD CONSTRAINT "hr_celebrations_planner_id_hr_employees_id_fk" FOREIGN KEY ("planner_id") REFERENCES "public"."hr_employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_party_asks" ADD CONSTRAINT "hr_party_asks_honoree_id_hr_employees_id_fk" FOREIGN KEY ("honoree_id") REFERENCES "public"."hr_employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_party_asks" ADD CONSTRAINT "hr_party_asks_from_employee_id_hr_employees_id_fk" FOREIGN KEY ("from_employee_id") REFERENCES "public"."hr_employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "hr_celebration_invite_uq" ON "hr_celebration_invites" USING btree ("celebration_id","employee_id");--> statement-breakpoint
CREATE INDEX "hr_celebration_invite_emp" ON "hr_celebration_invites" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "hr_celebration_honoree" ON "hr_celebrations" USING btree ("honoree_id","year");--> statement-breakpoint
CREATE UNIQUE INDEX "hr_party_ask_uq" ON "hr_party_asks" USING btree ("honoree_id","year","from_employee_id");--> statement-breakpoint
CREATE INDEX "hr_party_ask_honoree" ON "hr_party_asks" USING btree ("honoree_id","year");