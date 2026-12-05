-- دسترسی برنامه فقط از سرور و با اتصال PostgreSQL انجام می‌شود.
-- RLS بدون policy دسترسی نقش‌های مرورگر را مسدود می‌کند.
ALTER TABLE public."admin_sessions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public."admin_users" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public."audit_logs" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public."calibration_decisions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public."cycle_participants" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public."employee_cycle_tags" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public."employees" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public."evaluation_answers" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public."evaluation_assignments" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public."evaluation_cycles" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public."evaluation_links" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public."evaluation_tags" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public."evaluations" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public."import_batches" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public."org_units" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public."question_options" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public."questions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public."rate_limit_hits" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public."relationships" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public."settings" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public."tags" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DO $$
DECLARE role_name text; table_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      FOREACH table_name IN ARRAY ARRAY['admin_sessions','admin_users','audit_logs','calibration_decisions','cycle_participants','employee_cycle_tags','employees','evaluation_answers','evaluation_assignments','evaluation_cycles','evaluation_links','evaluation_tags','evaluations','import_batches','org_units','question_options','questions','rate_limit_hits','relationships','settings','tags'] LOOP
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %I', table_name, role_name);
      END LOOP;
    END IF;
  END LOOP;
END $$;
