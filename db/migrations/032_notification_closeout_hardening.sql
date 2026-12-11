-- Up Migration
-- Phase 6.3B.3A Final Closeout Hardening:
-- 1. Durable Stage 1 simulated Resend idempotency ledger (`*_test` databases only)
--    so reconciliation survives adapter recreation, worker restarts and multi-process runs.
-- 2. Explicit separation of schema installation time, local simulation cutoff, and
--    unactivated future hosted / live delivery boundaries on control, intent, and job tables.
-- 3. Database-layer enforcement preventing pre-cutoff intent creation and blocking
--    re-queuing of uncertain SMS notifications without verified provider idempotency.

CREATE TABLE supplier_notification_sim_ledger (
  provider_name text NOT NULL CHECK (provider_name = 'simulated-resend'),
  idempotency_key text NOT NULL CHECK (idempotency_key ~ '^ghm-notif-v1:[0-9a-f]{40}$'),
  notification_id uuid NOT NULL,
  correlation_id uuid NOT NULL,
  provider_ref text NOT NULL CHECK (char_length(btrim(provider_ref)) BETWEEN 1 AND 200),
  simulated boolean NOT NULL DEFAULT true CHECK (simulated = true),
  dispatch_count integer NOT NULL DEFAULT 1 CHECK (dispatch_count >= 1),
  content_preview_length integer NOT NULL DEFAULT 0 CHECK (content_preview_length >= 0),
  accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (provider_name, idempotency_key)
);

CREATE FUNCTION protect_supplier_notification_sim_ledger_fn() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF right(current_database(), 5) <> '_test' THEN
    RAISE EXCEPTION 'Stage 1 simulated provider ledger requires an isolated _test database' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'DELETE' OR TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'supplier_notification_sim_ledger is append-only in Stage 1' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.provider_name <> OLD.provider_name
       OR NEW.idempotency_key <> OLD.idempotency_key
       OR NEW.notification_id <> OLD.notification_id
       OR NEW.correlation_id <> OLD.correlation_id
       OR NEW.provider_ref <> OLD.provider_ref
       OR NEW.simulated <> OLD.simulated
       OR NEW.accepted_at <> OLD.accepted_at
       OR NEW.dispatch_count < OLD.dispatch_count THEN
      RAISE EXCEPTION 'Simulated provider ledger identity fields are immutable' USING ERRCODE = '42501';
    END IF;
    NEW.updated_at := clock_timestamp();
  END IF;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION protect_supplier_notification_sim_ledger_fn() FROM PUBLIC;

CREATE TRIGGER protect_supplier_notification_sim_ledger
  BEFORE INSERT OR UPDATE OR DELETE ON supplier_notification_sim_ledger
  FOR EACH ROW EXECUTE FUNCTION protect_supplier_notification_sim_ledger_fn();

CREATE TRIGGER reject_truncate_supplier_notification_sim_ledger
  BEFORE TRUNCATE ON supplier_notification_sim_ledger
  FOR EACH STATEMENT EXECUTE FUNCTION protect_supplier_notification_sim_ledger_fn();

-- Distinguish schema installation time from local simulation eligibility and
-- keep future hosted / live delivery boundaries explicitly unactivated (NULL) in Stage 1.
ALTER TABLE supplier_notification_control
  ADD COLUMN schema_installed_at timestamptz,
  ADD COLUMN delivery_mode text NOT NULL DEFAULT 'local_simulated' CHECK (delivery_mode = 'local_simulated'),
  ADD COLUMN hosted_eligible_from timestamptz CHECK (hosted_eligible_from IS NULL),
  ADD COLUMN live_delivery_eligible_from timestamptz CHECK (live_delivery_eligible_from IS NULL);

UPDATE supplier_notification_control
   SET schema_installed_at = eligible_from
 WHERE schema_installed_at IS NULL;

ALTER TABLE supplier_notification_control
  ALTER COLUMN schema_installed_at SET NOT NULL,
  ALTER COLUMN schema_installed_at SET DEFAULT clock_timestamp();

CREATE FUNCTION protect_supplier_notification_control_fn() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'DELETE' OR TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'supplier_notification_control cannot be deleted or truncated' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.pipeline_key <> OLD.pipeline_key
       OR NEW.schema_installed_at <> OLD.schema_installed_at
       OR NEW.delivery_mode <> OLD.delivery_mode THEN
      RAISE EXCEPTION 'Notification control identity and schema installation timestamp are immutable' USING ERRCODE = '42501';
    END IF;
    NEW.updated_at := clock_timestamp();
  END IF;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION protect_supplier_notification_control_fn() FROM PUBLIC;

CREATE TRIGGER protect_supplier_notification_control
  BEFORE UPDATE OR DELETE ON supplier_notification_control
  FOR EACH ROW EXECUTE FUNCTION protect_supplier_notification_control_fn();

CREATE TRIGGER reject_truncate_supplier_notification_control
  BEFORE TRUNCATE ON supplier_notification_control
  FOR EACH STATEMENT EXECUTE FUNCTION protect_supplier_notification_control_fn();

-- Permanently tag Stage 1 intents and jobs as local_simulated so pending simulation
-- records can never accidentally be claimed or dispatched by future live delivery.
ALTER TABLE supplier_notification_intent
  ADD COLUMN delivery_mode text NOT NULL DEFAULT 'local_simulated' CHECK (delivery_mode = 'local_simulated');

ALTER TABLE supplier_notification_job
  ADD COLUMN delivery_mode text NOT NULL DEFAULT 'local_simulated' CHECK (delivery_mode = 'local_simulated');

-- Strengthen intent guard: enforce immutable delivery_mode AND block pre-cutoff
-- historical opportunities from bypassing supplier_notification_control.eligible_from.
CREATE OR REPLACE FUNCTION enforce_supplier_notification_intent_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  opp_issuer text;
  opp_job_id uuid;
  opp_created_at timestamptz;
  job_mode text;
  job_policy text;
  ctrl_eligible_from timestamptz;
  ctrl_delivery_mode text;
BEGIN
  IF right(current_database(), 5) <> '_test' THEN
    RAISE EXCEPTION 'Stage 1 supplier notification intents require an isolated _test database' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.opportunity_id <> OLD.opportunity_id
       OR NEW.organization_id <> OLD.organization_id
       OR NEW.match_job_id <> OLD.match_job_id
       OR NEW.match_policy <> OLD.match_policy
       OR NEW.event_type <> OLD.event_type
       OR NEW.correlation_id <> OLD.correlation_id
       OR NEW.created_at <> OLD.created_at
       OR NEW.delivery_mode <> OLD.delivery_mode THEN
      RAISE EXCEPTION 'Notification intent identity fields are immutable' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  SELECT g.issuer, g.match_job_id, g.created_at, j.mode, j.policy
    INTO opp_issuer, opp_job_id, opp_created_at, job_mode, job_policy
    FROM public.supplier_opportunity g
    JOIN public.geographic_match_job j ON j.id = g.match_job_id
   WHERE g.id = NEW.opportunity_id AND g.organization_id = NEW.organization_id;

  IF opp_issuer IS NULL
     OR opp_issuer <> 'geographic_worker'
     OR opp_job_id IS DISTINCT FROM NEW.match_job_id
     OR job_mode <> 'automatic'
     OR job_policy IS DISTINCT FROM NEW.match_policy THEN
    RAISE EXCEPTION 'Notification intent must reference an automatic real-world supplier opportunity' USING ERRCODE = '23514';
  END IF;

  SELECT c.eligible_from, c.delivery_mode
    INTO ctrl_eligible_from, ctrl_delivery_mode
    FROM public.supplier_notification_control c
   WHERE c.pipeline_key = 'real_world_supplier_opportunity_v1';

  IF ctrl_eligible_from IS NULL
     OR ctrl_delivery_mode IS DISTINCT FROM NEW.delivery_mode
     OR opp_created_at < ctrl_eligible_from THEN
    RAISE EXCEPTION 'Notification intent cannot bypass the historical activation cutoff' USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION enforce_supplier_notification_intent_guard() FROM PUBLIC;

-- Strengthen job lifecycle guard: enforce immutable delivery_mode and block
-- re-queuing of AMBIGUOUS SMS notifications lacking verified provider idempotency.
CREATE OR REPLACE FUNCTION enforce_supplier_notification_job_lifecycle() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF right(current_database(), 5) <> '_test' THEN
    RAISE EXCEPTION 'Stage 1 supplier notification jobs require an isolated _test database' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.state NOT IN ('PENDING', 'SUPPRESSED') THEN
      RAISE EXCEPTION 'Notification job must start in PENDING or SUPPRESSED state' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  -- Identity fields and delivery_mode are strictly immutable after creation.
  IF NEW.opportunity_id <> OLD.opportunity_id
     OR NEW.organization_id <> OLD.organization_id
     OR NEW.recipient_id <> OLD.recipient_id
     OR NEW.channel <> OLD.channel
     OR NEW.purpose <> OLD.purpose
     OR NEW.match_policy <> OLD.match_policy
     OR NEW.template_key <> OLD.template_key
     OR NEW.idempotency_key <> OLD.idempotency_key
     OR NEW.correlation_id <> OLD.correlation_id
     OR NEW.created_at <> OLD.created_at
     OR NEW.delivery_mode <> OLD.delivery_mode THEN
    RAISE EXCEPTION 'Notification job identity fields are immutable' USING ERRCODE = '42501';
  END IF;

  -- Terminal states cannot be resurrected or modified.
  IF OLD.state IN ('PROVIDER_ACCEPTED', 'SUPPRESSED', 'FAILED_TERMINAL') THEN
    RAISE EXCEPTION 'Terminal notification jobs cannot transition out of %', OLD.state USING ERRCODE = '23514';
  END IF;

  -- Monotonic fencing token protection against stale workers.
  IF NEW.fencing_token < OLD.fencing_token THEN
    RAISE EXCEPTION 'Notification job fencing_token must be monotonically non-decreasing' USING ERRCODE = '23514';
  END IF;
  IF NEW.max_attempts <> OLD.max_attempts AND NOT (
    OLD.state = 'AMBIGUOUS' AND NEW.state = 'PENDING' AND NEW.max_attempts = OLD.max_attempts + 1
  ) THEN
    RAISE EXCEPTION 'Notification job max_attempts may only increment by 1 during explicit AMBIGUOUS resend authorization' USING ERRCODE = '23514';
  END IF;
  IF NEW.state = 'CLAIMED' AND OLD.state <> 'CLAIMED' AND NEW.fencing_token <> OLD.fencing_token + 1 THEN
    RAISE EXCEPTION 'Claiming a notification job must increment fencing_token by 1' USING ERRCODE = '23514';
  END IF;

  -- Enforce explicit state-machine transitions whenever state changes.
  IF NEW.state <> OLD.state THEN
    IF OLD.state = 'PENDING' AND NEW.state NOT IN ('CLAIMED', 'SUPPRESSED') THEN
      RAISE EXCEPTION 'Invalid notification transition from PENDING to %', NEW.state USING ERRCODE = '23514';
    ELSIF OLD.state = 'CLAIMED' AND NEW.state NOT IN ('DISPATCHING', 'PENDING', 'RETRY_SCHEDULED', 'SUPPRESSED', 'FAILED_TERMINAL') THEN
      RAISE EXCEPTION 'Invalid notification transition from CLAIMED to %', NEW.state USING ERRCODE = '23514';
    ELSIF OLD.state = 'DISPATCHING' AND NEW.state NOT IN ('PROVIDER_ACCEPTED', 'RETRY_SCHEDULED', 'FAILED_TERMINAL', 'AMBIGUOUS', 'SUPPRESSED') THEN
      RAISE EXCEPTION 'Invalid notification transition from DISPATCHING to %', NEW.state USING ERRCODE = '23514';
    ELSIF OLD.state = 'RETRY_SCHEDULED' AND NEW.state NOT IN ('CLAIMED', 'SUPPRESSED', 'FAILED_TERMINAL') THEN
      RAISE EXCEPTION 'Invalid notification transition from RETRY_SCHEDULED to %', NEW.state USING ERRCODE = '23514';
    ELSIF OLD.state = 'AMBIGUOUS' THEN
      IF NEW.state NOT IN ('PROVIDER_ACCEPTED', 'RETRY_SCHEDULED', 'PENDING', 'FAILED_TERMINAL', 'SUPPRESSED') THEN
        RAISE EXCEPTION 'Invalid notification transition from AMBIGUOUS to %', NEW.state USING ERRCODE = '23514';
      END IF;
      IF OLD.channel = 'sms' AND NEW.state IN ('PENDING', 'RETRY_SCHEDULED') THEN
        RAISE EXCEPTION 'Ambiguous SMS notifications cannot be re-queued without verified provider idempotency' USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;

  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION enforce_supplier_notification_job_lifecycle() FROM PUBLIC;

-- Down Migration
-- Forward-only.
