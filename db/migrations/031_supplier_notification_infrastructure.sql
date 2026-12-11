-- Up Migration
-- Phase 6.3B.3A: Durable asynchronous supplier notification infrastructure
-- (Stage 1: isolated local simulation only; zero live external provider delivery).

-- Authoritative verified SMS destination table (never stored in notification queues).
CREATE TABLE supplier_notification_contact (
  user_id text PRIMARY KEY REFERENCES "user" (id),
  sms_phone_e164 text CHECK (sms_phone_e164 IS NULL OR sms_phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  sms_verified_at timestamptz,
  sms_verification_generation integer NOT NULL DEFAULT 0 CHECK (sms_verification_generation >= 0),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (sms_verified_at IS NULL OR sms_phone_e164 IS NOT NULL)
);

-- Explicit historical eligibility boundary so migration or initial enablement
-- never automatically backfills or dispatches historical opportunities.
CREATE TABLE supplier_notification_control (
  pipeline_key text PRIMARY KEY CHECK (pipeline_key = 'real_world_supplier_opportunity_v1'),
  eligible_from timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

INSERT INTO supplier_notification_control (pipeline_key, eligible_from)
VALUES ('real_world_supplier_opportunity_v1', clock_timestamp())
ON CONFLICT (pipeline_key) DO NOTHING;

-- Durable notification intent / outbox persisted atomically with committed real-world
-- supplier_opportunity issuance (or materialized via bounded reconciliation after eligible_from).
CREATE TABLE supplier_notification_intent (
  opportunity_id uuid PRIMARY KEY,
  organization_id uuid NOT NULL,
  match_job_id uuid NOT NULL REFERENCES geographic_match_job (id),
  match_policy text NOT NULL CHECK (match_policy IN ('service-50000-wgs84-real-v1', 'package-50000-wgs84-real-v1')),
  event_type text NOT NULL DEFAULT 'opportunity_issued' CHECK (event_type = 'opportunity_issued'),
  correlation_id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ingested_at timestamptz,
  FOREIGN KEY (opportunity_id, organization_id) REFERENCES supplier_opportunity (id, organization_id),
  CHECK (ingested_at IS NULL OR ingested_at >= created_at)
);

CREATE INDEX supplier_notification_intent_pending_idx
  ON supplier_notification_intent (created_at, opportunity_id)
  WHERE ingested_at IS NULL;

CREATE FUNCTION enforce_supplier_notification_intent_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  opp_issuer text;
  opp_job_id uuid;
  job_mode text;
  job_policy text;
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
       OR NEW.created_at <> OLD.created_at THEN
      RAISE EXCEPTION 'Notification intent identity fields are immutable' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  SELECT g.issuer, g.match_job_id, j.mode, j.policy
    INTO opp_issuer, opp_job_id, job_mode, job_policy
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

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION enforce_supplier_notification_intent_guard() FROM PUBLIC;

CREATE TRIGGER protect_supplier_notification_intent
  BEFORE INSERT OR UPDATE ON supplier_notification_intent
  FOR EACH ROW EXECUTE FUNCTION enforce_supplier_notification_intent_guard();

-- Durable per-(opportunity, recipient, channel) notification job.
-- Intentionally stores ZERO raw contact addresses, customer PII, secrets or message bodies.
CREATE TABLE supplier_notification_job (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  recipient_id text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('email', 'sms')),
  purpose text NOT NULL DEFAULT 'opportunity_issued' CHECK (purpose = 'opportunity_issued'),
  match_policy text NOT NULL CHECK (match_policy IN ('service-50000-wgs84-real-v1', 'package-50000-wgs84-real-v1')),
  template_key text NOT NULL CHECK (template_key IN ('supplier-opportunity-v1', 'supplier-package-opportunity-v1')),
  recipient_generation integer NOT NULL CHECK (recipient_generation >= 0),
  membership_generation integer NOT NULL CHECK (membership_generation >= 0),
  idempotency_key text NOT NULL UNIQUE CHECK (idempotency_key ~ '^ghm-notif-v1:[0-9a-f]{40}$'),
  correlation_id uuid NOT NULL,
  state text NOT NULL DEFAULT 'PENDING' CHECK (state IN (
    'PENDING',
    'CLAIMED',
    'DISPATCHING',
    'RETRY_SCHEDULED',
    'PROVIDER_ACCEPTED',
    'SUPPRESSED',
    'FAILED_TERMINAL',
    'AMBIGUOUS'
  )),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 20),
  fencing_token integer NOT NULL DEFAULT 0 CHECK (fencing_token >= 0),
  claim_token uuid,
  claimed_by text CHECK (claimed_by IS NULL OR char_length(btrim(claimed_by)) BETWEEN 1 AND 128),
  claimed_at timestamptz,
  lease_expires_at timestamptz,
  last_dispatch_started_at timestamptz,
  next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  provider_name text CHECK (provider_name IS NULL OR provider_name IN ('simulated-resend', 'simulated-sparrow-sms')),
  provider_ref text CHECK (provider_ref IS NULL OR char_length(btrim(provider_ref)) BETWEEN 1 AND 200),
  accepted_at timestamptz,
  last_failure_code text CHECK (last_failure_code IS NULL OR last_failure_code IN (
    'retryable_rejection',
    'provider_throttled',
    'permanent_rejection',
    'invalid_destination',
    'timeout_before_acceptance',
    'timeout_unknown_acceptance',
    'unknown_acceptance',
    'worker_crashed_during_dispatch',
    'max_attempts_exceeded',
    'opportunity_expired_during_retry',
    'rate_limited',
    'quiet_hours',
    'configuration_invalid',
    'operator_abandoned'
  )),
  suppression_reason text CHECK (suppression_reason IS NULL OR suppression_reason IN (
    'opportunity_revoked',
    'opportunity_expired',
    'request_withdrawn',
    'request_superseded',
    'consent_withdrawn',
    'customer_auth_changed',
    'supplier_suspended',
    'geographic_grant_revoked',
    'recipient_membership_revoked',
    'recipient_unauthorized_role',
    'recipient_ineligible',
    'unverified_destination',
    'unsafe_recipient_domain',
    'channel_disabled',
    'recipient_preference_disabled',
    'policy_closed'
  )),
  terminal_outcome text CHECK (terminal_outcome IS NULL OR terminal_outcome IN (
    'PROVIDER_ACCEPTED',
    'SUPPRESSED',
    'FAILED_TERMINAL'
  )),
  terminal_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (opportunity_id, recipient_id, channel),
  FOREIGN KEY (opportunity_id, organization_id) REFERENCES supplier_opportunity (id, organization_id),
  FOREIGN KEY (organization_id, recipient_id) REFERENCES organization_membership (organization_id, user_id),
  CHECK (attempt_count <= max_attempts),
  CHECK (
    (match_policy = 'service-50000-wgs84-real-v1' AND template_key = 'supplier-opportunity-v1')
    OR (match_policy = 'package-50000-wgs84-real-v1' AND template_key = 'supplier-package-opportunity-v1')
  ),
  CHECK (
    (state IN ('CLAIMED', 'DISPATCHING') AND claim_token IS NOT NULL AND claimed_by IS NOT NULL AND lease_expires_at IS NOT NULL)
    OR (state NOT IN ('CLAIMED', 'DISPATCHING') AND claim_token IS NULL AND lease_expires_at IS NULL)
  ),
  CHECK (state <> 'DISPATCHING' OR last_dispatch_started_at IS NOT NULL),
  CHECK (state <> 'PROVIDER_ACCEPTED' OR (provider_ref IS NOT NULL AND accepted_at IS NOT NULL AND terminal_outcome = 'PROVIDER_ACCEPTED' AND terminal_at IS NOT NULL)),
  CHECK (state <> 'SUPPRESSED' OR (suppression_reason IS NOT NULL AND terminal_outcome = 'SUPPRESSED' AND terminal_at IS NOT NULL)),
  CHECK (state <> 'FAILED_TERMINAL' OR (last_failure_code IS NOT NULL AND terminal_outcome = 'FAILED_TERMINAL' AND terminal_at IS NOT NULL)),
  CHECK (state <> 'AMBIGUOUS' OR (last_failure_code IS NOT NULL AND terminal_outcome IS NULL AND terminal_at IS NULL)),
  CHECK (state NOT IN ('PENDING', 'CLAIMED', 'DISPATCHING', 'RETRY_SCHEDULED') OR (terminal_outcome IS NULL AND terminal_at IS NULL))
);

CREATE INDEX supplier_notification_job_pending_idx
  ON supplier_notification_job (next_attempt_at, created_at, id)
  WHERE state = 'PENDING';

CREATE INDEX supplier_notification_job_retry_idx
  ON supplier_notification_job (next_attempt_at, id)
  WHERE state = 'RETRY_SCHEDULED';

CREATE INDEX supplier_notification_job_lease_idx
  ON supplier_notification_job (lease_expires_at, id)
  WHERE state IN ('CLAIMED', 'DISPATCHING');

CREATE INDEX supplier_notification_job_ops_idx
  ON supplier_notification_job (state, channel, updated_at DESC, id);

CREATE INDEX supplier_notification_job_org_idx
  ON supplier_notification_job (organization_id, created_at DESC, id);

CREATE FUNCTION enforce_supplier_notification_job_lifecycle() RETURNS trigger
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

  -- Identity fields are strictly immutable after creation.
  IF NEW.opportunity_id <> OLD.opportunity_id
     OR NEW.organization_id <> OLD.organization_id
     OR NEW.recipient_id <> OLD.recipient_id
     OR NEW.channel <> OLD.channel
     OR NEW.purpose <> OLD.purpose
     OR NEW.match_policy <> OLD.match_policy
     OR NEW.template_key <> OLD.template_key
     OR NEW.idempotency_key <> OLD.idempotency_key
     OR NEW.correlation_id <> OLD.correlation_id
     OR NEW.created_at <> OLD.created_at THEN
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
    ELSIF OLD.state = 'AMBIGUOUS' AND NEW.state NOT IN ('PROVIDER_ACCEPTED', 'RETRY_SCHEDULED', 'PENDING', 'FAILED_TERMINAL', 'SUPPRESSED') THEN
      RAISE EXCEPTION 'Invalid notification transition from AMBIGUOUS to %', NEW.state USING ERRCODE = '23514';
    END IF;
  END IF;

  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION enforce_supplier_notification_job_lifecycle() FROM PUBLIC;

CREATE TRIGGER protect_supplier_notification_job
  BEFORE INSERT OR UPDATE ON supplier_notification_job
  FOR EACH ROW EXECUTE FUNCTION enforce_supplier_notification_job_lifecycle();

-- Durable attempt and outcome audit log.
CREATE TABLE supplier_notification_attempt (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES supplier_notification_job (id),
  attempt_number integer NOT NULL CHECK (attempt_number >= 0),
  fencing_token integer NOT NULL CHECK (fencing_token >= 0),
  worker_id text NOT NULL CHECK (char_length(btrim(worker_id)) BETWEEN 1 AND 128),
  channel text NOT NULL CHECK (channel IN ('email', 'sms')),
  provider_name text NOT NULL CHECK (provider_name IN (
    'simulated-resend',
    'simulated-sparrow-sms',
    'policy-guard',
    'reconciler',
    'operator'
  )),
  simulated boolean NOT NULL DEFAULT true CHECK (simulated = true),
  idempotency_key text NOT NULL,
  correlation_id uuid NOT NULL,
  outcome text NOT NULL CHECK (outcome IN (
    'DISPATCH_STARTED',
    'PROVIDER_ACCEPTED',
    'RETRYABLE_REJECTION',
    'THROTTLED',
    'PERMANENT_REJECTION',
    'AMBIGUOUS',
    'SUPPRESSED',
    'DEFERRED',
    'CLAIM_EXPIRED_BEFORE_DISPATCH',
    'WORKER_CRASHED_DURING_DISPATCH',
    'RECONCILED_ACCEPTED',
    'RECONCILED_NOT_FOUND',
    'OPERATOR_RESOLVED'
  )),
  failure_code text,
  provider_ref text,
  retry_after_seconds integer CHECK (retry_after_seconds IS NULL OR retry_after_seconds >= 0),
  duration_ms integer CHECK (duration_ms IS NULL OR duration_ms >= 0),
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  completed_at timestamptz,
  CHECK (completed_at IS NULL OR completed_at >= started_at)
);

CREATE INDEX supplier_notification_attempt_job_idx
  ON supplier_notification_attempt (job_id, started_at DESC, id);

CREATE UNIQUE INDEX supplier_notification_attempt_dispatch_fence_idx
  ON supplier_notification_attempt (job_id, attempt_number, fencing_token)
  WHERE attempt_number > 0 AND provider_name IN ('simulated-resend', 'simulated-sparrow-sms');

CREATE FUNCTION protect_supplier_notification_attempt_audit() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'DELETE' OR TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'supplier_notification_attempt is append-only' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.outcome <> 'DISPATCH_STARTED' THEN
      RAISE EXCEPTION 'Completed notification attempts are immutable' USING ERRCODE = '42501';
    END IF;
    IF NEW.job_id <> OLD.job_id
       OR NEW.attempt_number <> OLD.attempt_number
       OR NEW.fencing_token <> OLD.fencing_token
       OR NEW.worker_id <> OLD.worker_id
       OR NEW.channel <> OLD.channel
       OR NEW.provider_name <> OLD.provider_name
       OR NEW.simulated <> OLD.simulated
       OR NEW.idempotency_key <> OLD.idempotency_key
       OR NEW.correlation_id <> OLD.correlation_id
       OR NEW.started_at <> OLD.started_at THEN
      RAISE EXCEPTION 'Notification attempt identity fields are immutable' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION protect_supplier_notification_attempt_audit() FROM PUBLIC;

CREATE TRIGGER append_only_supplier_notification_attempt
  BEFORE UPDATE OR DELETE ON supplier_notification_attempt
  FOR EACH ROW EXECUTE FUNCTION protect_supplier_notification_attempt_audit();

CREATE TRIGGER reject_truncate_supplier_notification_attempt
  BEFORE TRUNCATE ON supplier_notification_attempt
  FOR EACH STATEMENT EXECUTE FUNCTION protect_supplier_notification_attempt_audit();

-- Multi-worker atomic rate-limit windows (global, per-organization, per-recipient).
CREATE TABLE supplier_notification_rate_window (
  scope_key text NOT NULL CHECK (char_length(btrim(scope_key)) BETWEEN 1 AND 160),
  channel text NOT NULL CHECK (channel IN ('email', 'sms')),
  window_start timestamptz NOT NULL,
  dispatch_count integer NOT NULL DEFAULT 0 CHECK (dispatch_count >= 0),
  PRIMARY KEY (scope_key, channel, window_start)
);

CREATE INDEX supplier_notification_rate_window_start_idx
  ON supplier_notification_rate_window (window_start);

-- Privacy-safe worker health / heartbeat evidence.
CREATE TABLE supplier_notification_worker_heartbeat (
  worker_id text PRIMARY KEY CHECK (char_length(btrim(worker_id)) BETWEEN 1 AND 128),
  status text NOT NULL CHECK (status IN ('running', 'idle', 'stopping', 'stopped')),
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  last_heartbeat_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  last_pass_duration_ms integer CHECK (last_pass_duration_ms IS NULL OR last_pass_duration_ms >= 0),
  processed_count bigint NOT NULL DEFAULT 0 CHECK (processed_count >= 0),
  accepted_count bigint NOT NULL DEFAULT 0 CHECK (accepted_count >= 0),
  suppressed_count bigint NOT NULL DEFAULT 0 CHECK (suppressed_count >= 0),
  retried_count bigint NOT NULL DEFAULT 0 CHECK (retried_count >= 0),
  failed_count bigint NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
  ambiguous_count bigint NOT NULL DEFAULT 0 CHECK (ambiguous_count >= 0)
);

-- Down Migration
-- Forward-only.
