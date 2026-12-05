CREATE TYPE "public"."admin_role" AS ENUM('ADMIN', 'VIEWER');--> statement-breakpoint
CREATE TYPE "public"."anonymity_mode" AS ENUM('NAMED', 'ANONYMOUS');--> statement-breakpoint
CREATE TYPE "public"."assignment_status" AS ENUM('PENDING', 'COMPLETED', 'EXEMPT');--> statement-breakpoint
CREATE TYPE "public"."cycle_status" AS ENUM('DRAFT', 'ACTIVE', 'CLOSED');--> statement-breakpoint
CREATE TYPE "public"."decision_status" AS ENUM('NONE', 'APPROVED_MANAGER', 'APPROVED_CALIBRATION', 'CHANGED');--> statement-breakpoint
CREATE TYPE "public"."evaluation_source" AS ENUM('FORM', 'JIRA_IMPORT', 'EXCEL_IMPORT', 'MANUAL');--> statement-breakpoint
CREATE TYPE "public"."link_type" AS ENUM('PUBLIC', 'PERSONAL');--> statement-breakpoint
CREATE TYPE "public"."question_type" AS ENUM('SCALE', 'SINGLE_CHOICE', 'TEXT', 'NUMBER');--> statement-breakpoint
CREATE TYPE "public"."relation_type" AS ENUM('MANAGER', 'STAKEHOLDER', 'PEER', 'SELF', 'OTHER');--> statement-breakpoint
CREATE TYPE "public"."tag_kind" AS ENUM('AUTO', 'MANUAL');--> statement-breakpoint
CREATE TABLE "admin_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip" text,
	"user_agent" text
);
--> statement-breakpoint
CREATE TABLE "admin_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"username" text NOT NULL,
	"email" text,
	"name" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" "admin_role" DEFAULT 'ADMIN' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"must_change_pass" boolean DEFAULT false NOT NULL,
	"last_login_at" timestamp with time zone,
	"failed_attempts" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid,
	"action" text NOT NULL,
	"entity" text NOT NULL,
	"entity_id" text,
	"meta" jsonb,
	"ip" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calibration_decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cycle_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"status" "decision_status" DEFAULT 'NONE' NOT NULL,
	"approved_score" double precision,
	"note" text,
	"decided_by_id" uuid,
	"decided_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cycle_participants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cycle_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"evaluated_in_cycle" boolean DEFAULT true NOT NULL,
	"evaluator_in_cycle" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "employee_cycle_tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cycle_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "employees" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"full_name" text NOT NULL,
	"normalized_name" text NOT NULL,
	"personnel_code" text,
	"email" text,
	"position" text,
	"org_unit_id" uuid,
	"active" boolean DEFAULT true NOT NULL,
	"archived_at" timestamp with time zone,
	"note" text,
	"aliases" text[] DEFAULT '{}' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "evaluation_answers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"evaluation_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"option_id" uuid,
	"value_text" text,
	"value_number" double precision
);
--> statement-breakpoint
CREATE TABLE "evaluation_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cycle_id" uuid NOT NULL,
	"evaluator_id" uuid NOT NULL,
	"target_id" uuid NOT NULL,
	"type" "relation_type" NOT NULL,
	"status" "assignment_status" DEFAULT 'PENDING' NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "evaluation_cycles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"code" text NOT NULL,
	"description" text,
	"jalali_year" integer NOT NULL,
	"start_date" timestamp with time zone NOT NULL,
	"end_date" timestamp with time zone NOT NULL,
	"deadline" timestamp with time zone,
	"status" "cycle_status" DEFAULT 'DRAFT' NOT NULL,
	"anonymity" "anonymity_mode" DEFAULT 'ANONYMOUS' NOT NULL,
	"allow_duplicate" boolean DEFAULT false NOT NULL,
	"allow_self_evaluation" boolean DEFAULT false NOT NULL,
	"public_link_enabled" boolean DEFAULT true NOT NULL,
	"weight_manager" double precision DEFAULT 0.6 NOT NULL,
	"weight_stakeholder" double precision DEFAULT 0.4 NOT NULL,
	"thresholds" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "evaluation_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cycle_id" uuid NOT NULL,
	"type" "link_type" NOT NULL,
	"token" text NOT NULL,
	"label" text NOT NULL,
	"evaluator_id" uuid,
	"active" boolean DEFAULT true NOT NULL,
	"expires_at" timestamp with time zone,
	"max_uses" integer,
	"used_count" integer DEFAULT 0 NOT NULL,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "evaluation_tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"evaluation_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "evaluations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cycle_id" uuid NOT NULL,
	"assignment_id" uuid,
	"evaluator_id" uuid NOT NULL,
	"target_id" uuid NOT NULL,
	"type" "relation_type" NOT NULL,
	"score" double precision,
	"score_level" integer,
	"score_max" integer,
	"comment" text,
	"source" "evaluation_source" DEFAULT 'FORM' NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"superseded_at" timestamp with time zone,
	"external_key" text,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_hash" text,
	"user_agent" text
);
--> statement-breakpoint
CREATE TABLE "import_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"file_name" text NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"summary" jsonb,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "org_units" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"parent_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "question_options" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"question_id" uuid NOT NULL,
	"order" integer DEFAULT 0 NOT NULL,
	"label" text NOT NULL,
	"percent" double precision,
	"level" integer,
	"excluded" boolean DEFAULT false NOT NULL,
	"match_keys" text[] DEFAULT '{}' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cycle_id" uuid NOT NULL,
	"applies_to" "relation_type",
	"order" integer DEFAULT 0 NOT NULL,
	"text" text NOT NULL,
	"help_text" text,
	"type" "question_type" DEFAULT 'SCALE' NOT NULL,
	"required" boolean DEFAULT true NOT NULL,
	"is_primary_score" boolean DEFAULT false NOT NULL,
	"min_value" double precision,
	"max_value" double precision,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limit_hits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "relationships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"evaluator_id" uuid NOT NULL,
	"target_id" uuid NOT NULL,
	"type" "relation_type" NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"order" integer DEFAULT 0 NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"kind" "tag_kind" DEFAULT 'MANUAL' NOT NULL,
	"color" text,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "admin_sessions" ADD CONSTRAINT "admin_sessions_user_id_admin_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."admin_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_admin_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."admin_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calibration_decisions" ADD CONSTRAINT "calibration_decisions_cycle_id_evaluation_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "public"."evaluation_cycles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calibration_decisions" ADD CONSTRAINT "calibration_decisions_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calibration_decisions" ADD CONSTRAINT "calibration_decisions_decided_by_id_admin_users_id_fk" FOREIGN KEY ("decided_by_id") REFERENCES "public"."admin_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cycle_participants" ADD CONSTRAINT "cycle_participants_cycle_id_evaluation_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "public"."evaluation_cycles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cycle_participants" ADD CONSTRAINT "cycle_participants_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_cycle_tags" ADD CONSTRAINT "employee_cycle_tags_cycle_id_evaluation_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "public"."evaluation_cycles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_cycle_tags" ADD CONSTRAINT "employee_cycle_tags_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_cycle_tags" ADD CONSTRAINT "employee_cycle_tags_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_org_unit_id_org_units_id_fk" FOREIGN KEY ("org_unit_id") REFERENCES "public"."org_units"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluation_answers" ADD CONSTRAINT "evaluation_answers_evaluation_id_evaluations_id_fk" FOREIGN KEY ("evaluation_id") REFERENCES "public"."evaluations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluation_answers" ADD CONSTRAINT "evaluation_answers_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluation_answers" ADD CONSTRAINT "evaluation_answers_option_id_question_options_id_fk" FOREIGN KEY ("option_id") REFERENCES "public"."question_options"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluation_assignments" ADD CONSTRAINT "evaluation_assignments_cycle_id_evaluation_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "public"."evaluation_cycles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluation_assignments" ADD CONSTRAINT "evaluation_assignments_evaluator_id_employees_id_fk" FOREIGN KEY ("evaluator_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluation_assignments" ADD CONSTRAINT "evaluation_assignments_target_id_employees_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluation_links" ADD CONSTRAINT "evaluation_links_cycle_id_evaluation_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "public"."evaluation_cycles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluation_links" ADD CONSTRAINT "evaluation_links_evaluator_id_employees_id_fk" FOREIGN KEY ("evaluator_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluation_tags" ADD CONSTRAINT "evaluation_tags_evaluation_id_evaluations_id_fk" FOREIGN KEY ("evaluation_id") REFERENCES "public"."evaluations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluation_tags" ADD CONSTRAINT "evaluation_tags_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_cycle_id_evaluation_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "public"."evaluation_cycles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_assignment_id_evaluation_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."evaluation_assignments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_evaluator_id_employees_id_fk" FOREIGN KEY ("evaluator_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_target_id_employees_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_created_by_id_admin_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."admin_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_options" ADD CONSTRAINT "question_options_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_cycle_id_evaluation_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "public"."evaluation_cycles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "relationships" ADD CONSTRAINT "relationships_evaluator_id_employees_id_fk" FOREIGN KEY ("evaluator_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "relationships" ADD CONSTRAINT "relationships_target_id_employees_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "admin_sessions_token_key" ON "admin_sessions" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "admin_sessions_user_idx" ON "admin_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "admin_sessions_expires_idx" ON "admin_sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "admin_users_username_key" ON "admin_users" USING btree ("username");--> statement-breakpoint
CREATE INDEX "audit_logs_entity_idx" ON "audit_logs" USING btree ("entity","entity_id");--> statement-breakpoint
CREATE INDEX "audit_logs_created_idx" ON "audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "calibration_decisions_unique" ON "calibration_decisions" USING btree ("cycle_id","employee_id");--> statement-breakpoint
CREATE INDEX "calibration_decisions_cycle_idx" ON "calibration_decisions" USING btree ("cycle_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cycle_participants_unique" ON "cycle_participants" USING btree ("cycle_id","employee_id");--> statement-breakpoint
CREATE INDEX "cycle_participants_cycle_idx" ON "cycle_participants" USING btree ("cycle_id");--> statement-breakpoint
CREATE UNIQUE INDEX "employee_cycle_tags_unique" ON "employee_cycle_tags" USING btree ("cycle_id","employee_id","tag_id");--> statement-breakpoint
CREATE UNIQUE INDEX "employees_personnel_code_key" ON "employees" USING btree ("personnel_code");--> statement-breakpoint
CREATE INDEX "employees_normalized_idx" ON "employees" USING btree ("normalized_name");--> statement-breakpoint
CREATE INDEX "employees_active_idx" ON "employees" USING btree ("active");--> statement-breakpoint
CREATE INDEX "employees_org_unit_idx" ON "employees" USING btree ("org_unit_id");--> statement-breakpoint
CREATE UNIQUE INDEX "evaluation_answers_unique" ON "evaluation_answers" USING btree ("evaluation_id","question_id");--> statement-breakpoint
CREATE INDEX "evaluation_answers_question_idx" ON "evaluation_answers" USING btree ("question_id");--> statement-breakpoint
CREATE UNIQUE INDEX "evaluation_assignments_token_key" ON "evaluation_assignments" USING btree ("token");--> statement-breakpoint
CREATE UNIQUE INDEX "evaluation_assignments_unique" ON "evaluation_assignments" USING btree ("cycle_id","evaluator_id","target_id");--> statement-breakpoint
CREATE INDEX "evaluation_assignments_cycle_status_idx" ON "evaluation_assignments" USING btree ("cycle_id","status");--> statement-breakpoint
CREATE INDEX "evaluation_assignments_evaluator_idx" ON "evaluation_assignments" USING btree ("evaluator_id");--> statement-breakpoint
CREATE INDEX "evaluation_assignments_target_idx" ON "evaluation_assignments" USING btree ("target_id");--> statement-breakpoint
CREATE UNIQUE INDEX "evaluation_cycles_code_key" ON "evaluation_cycles" USING btree ("code");--> statement-breakpoint
CREATE INDEX "evaluation_cycles_status_idx" ON "evaluation_cycles" USING btree ("status");--> statement-breakpoint
CREATE INDEX "evaluation_cycles_year_idx" ON "evaluation_cycles" USING btree ("jalali_year");--> statement-breakpoint
CREATE UNIQUE INDEX "evaluation_links_token_key" ON "evaluation_links" USING btree ("token");--> statement-breakpoint
CREATE INDEX "evaluation_links_cycle_idx" ON "evaluation_links" USING btree ("cycle_id","type");--> statement-breakpoint
CREATE INDEX "evaluation_links_evaluator_idx" ON "evaluation_links" USING btree ("evaluator_id");--> statement-breakpoint
CREATE UNIQUE INDEX "evaluation_tags_unique" ON "evaluation_tags" USING btree ("evaluation_id","tag_id");--> statement-breakpoint
CREATE UNIQUE INDEX "evaluations_unique_per_relation" ON "evaluations" USING btree ("cycle_id","evaluator_id","target_id","revision");--> statement-breakpoint
CREATE INDEX "evaluations_cycle_target_idx" ON "evaluations" USING btree ("cycle_id","target_id");--> statement-breakpoint
CREATE INDEX "evaluations_cycle_evaluator_idx" ON "evaluations" USING btree ("cycle_id","evaluator_id");--> statement-breakpoint
CREATE INDEX "evaluations_submitted_idx" ON "evaluations" USING btree ("submitted_at");--> statement-breakpoint
CREATE INDEX "import_batches_created_idx" ON "import_batches" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "org_units_name_key" ON "org_units" USING btree ("name");--> statement-breakpoint
CREATE INDEX "question_options_question_idx" ON "question_options" USING btree ("question_id");--> statement-breakpoint
CREATE INDEX "questions_cycle_idx" ON "questions" USING btree ("cycle_id","applies_to");--> statement-breakpoint
CREATE UNIQUE INDEX "rate_limit_hits_unique" ON "rate_limit_hits" USING btree ("key","window_start");--> statement-breakpoint
CREATE INDEX "rate_limit_hits_window_idx" ON "rate_limit_hits" USING btree ("window_start");--> statement-breakpoint
CREATE UNIQUE INDEX "relationships_unique" ON "relationships" USING btree ("evaluator_id","target_id","type");--> statement-breakpoint
CREATE INDEX "relationships_target_idx" ON "relationships" USING btree ("target_id");--> statement-breakpoint
CREATE INDEX "relationships_evaluator_idx" ON "relationships" USING btree ("evaluator_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tags_name_key" ON "tags" USING btree ("name");