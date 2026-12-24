CREATE TABLE "hr_letter_signers" (
	"role" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"set_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hr_letters" ADD COLUMN "signatory_role" text;--> statement-breakpoint
ALTER TABLE "hr_letters" ADD COLUMN "signature" jsonb;