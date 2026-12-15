-- A single owner-configured, disposable mock credit window. Runtime cannot provision or expand it.
CREATE TABLE phone_otp_mock_control (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  active_from timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  paused boolean NOT NULL DEFAULT true,
  recipient_allowlist text[] NOT NULL CHECK (cardinality(recipient_allowlist) BETWEEN 1 AND 100),
  account_attempt_cap integer NOT NULL CHECK (account_attempt_cap BETWEEN 1 AND 100),
  recipient_attempt_cap integer NOT NULL CHECK (recipient_attempt_cap BETWEEN 1 AND 100),
  attempt_cap integer NOT NULL CHECK (attempt_cap BETWEEN 1 AND 10000),
  segment_cap integer NOT NULL CHECK (segment_cap BETWEEN 1 AND 10000),
  paisa_per_segment integer NOT NULL CHECK (paisa_per_segment BETWEEN 0 AND 1000000),
  monetary_cap_paisa integer NOT NULL CHECK (monetary_cap_paisa >= 0),
  reconciled_segment_ceiling integer NOT NULL CHECK (reconciled_segment_ceiling BETWEEN 0 AND 10000),
  balance_observed_at timestamptz NOT NULL,
  CHECK (expires_at > active_from AND expires_at <= active_from + interval '24 hours'),
  CHECK (current_database() ~* '^[a-z0-9_]+_test$')
);

CREATE TABLE phone_otp_dispatch_job (
  id uuid PRIMARY KEY,
  challenge_id uuid UNIQUE REFERENCES phone_verification_challenge (id) ON DELETE SET NULL,
  purpose text NOT NULL CHECK (purpose IN ('verify_account_phone', 'verify_phone_change')),
  account_key bytea NOT NULL CHECK (octet_length(account_key) = 32),
  recipient_key bytea NOT NULL CHECK (octet_length(recipient_key) = 32),
  template_id text NOT NULL CHECK (template_id = 'ghumioo-mobile-verification'),
  template_version integer NOT NULL CHECK (template_version = 1),
  max_segments integer NOT NULL CHECK (max_segments = 1),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  encrypted_payload bytea CHECK (octet_length(encrypted_payload) = 34),
  state text NOT NULL DEFAULT 'queued' CHECK (state IN (
    'queued', 'claimed', 'admitted', 'canceled', 'accepted', 'rejected', 'ambiguous'
  )),
  reason text CHECK (reason IN ('expired', 'challenge_closed', 'stale_identity', 'invalid_payload',
    'recipient_not_authorized', 'budget_exhausted', 'claim_lost', 'queued', 'authentication',
    'insufficient_credits', 'invalid_destination', 'explicit_rejection', 'timeout',
    'connection_lost', 'unrecognized_response')),
  fence uuid,
  lease_until timestamptz,
  admitted_at timestamptz,
  reserved_segments integer,
  reserved_paisa integer CHECK (reserved_paisa >= 0),
  UNIQUE (id, fence),
  CHECK (expires_at > created_at AND expires_at <= created_at + interval '5 minutes'),
  CHECK ((encrypted_payload IS NOT NULL) = (state IN ('queued', 'claimed'))),
  CHECK (challenge_id IS NOT NULL OR state NOT IN ('queued', 'claimed')),
  CHECK ((lease_until IS NOT NULL) = (state IN ('claimed', 'admitted'))),
  CHECK ((fence IS NOT NULL) = (state IN ('claimed', 'admitted', 'accepted', 'rejected', 'ambiguous'))),
  CHECK ((admitted_at IS NOT NULL) = (state IN ('admitted', 'accepted', 'rejected', 'ambiguous'))),
  CHECK ((admitted_at IS NULL AND reserved_segments IS NULL AND reserved_paisa IS NULL)
      OR (admitted_at IS NOT NULL AND reserved_segments IS NOT NULL AND reserved_segments = max_segments AND reserved_paisa IS NOT NULL)),
  CHECK ((reason IS NOT NULL) = (state IN ('canceled', 'accepted', 'rejected', 'ambiguous'))),
  CHECK (current_database() ~* '^[a-z0-9_]+_test$')
);

CREATE INDEX phone_otp_dispatch_expiry ON phone_otp_dispatch_job (expires_at, id) WHERE state IN ('queued', 'claimed');
CREATE INDEX phone_otp_dispatch_leases ON phone_otp_dispatch_job (lease_until, id) WHERE state IN ('claimed', 'admitted');

-- Write-once, sanitized evidence for one admitted attempt. Recovery can finish a receipt without invoking transport.
CREATE TABLE phone_otp_dispatch_receipt (
  job_id uuid PRIMARY KEY,
  fence uuid NOT NULL,
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  outcome text NOT NULL CHECK (outcome IN ('accepted', 'rejected', 'ambiguous')),
  code text NOT NULL,
  provider_message_id text UNIQUE CHECK (provider_message_id ~ '^[1-9][0-9]{0,15}$'),
  reported_credits integer,
  network text CHECK (network IN ('ntc', 'ncell')),
  FOREIGN KEY (job_id, fence) REFERENCES phone_otp_dispatch_job (id, fence),
  CHECK ((outcome = 'accepted' AND code = 'queued' AND provider_message_id IS NOT NULL
          AND reported_credits IS NOT NULL AND reported_credits = 1 AND network IS NOT NULL)
      OR (provider_message_id IS NULL AND reported_credits IS NULL AND network IS NULL AND (
          (outcome = 'rejected' AND code IN ('authentication', 'insufficient_credits', 'invalid_destination', 'explicit_rejection'))
          OR (outcome = 'ambiguous' AND code IN ('timeout', 'connection_lost', 'unrecognized_response'))))),
  CHECK (current_database() ~* '^[a-z0-9_]+_test$')
);

CREATE FUNCTION lock_phone_otp_mock_control() RETURNS SETOF public.phone_otp_mock_control
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog AS $$
  SELECT * FROM public.phone_otp_mock_control WHERE singleton FOR UPDATE
$$;
REVOKE ALL ON FUNCTION lock_phone_otp_mock_control() FROM PUBLIC;

CREATE FUNCTION cancel_closed_phone_otp_dispatch() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP = 'DELETE' OR NEW.status <> 'active' THEN
    UPDATE public.phone_otp_dispatch_job
       SET state = 'canceled', reason = 'challenge_closed', encrypted_payload = NULL, fence = NULL, lease_until = NULL
     WHERE challenge_id = OLD.id AND state IN ('queued', 'claimed');
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION cancel_closed_phone_otp_dispatch() FROM PUBLIC;
CREATE TRIGGER cancel_phone_otp_dispatch_on_close
  AFTER UPDATE OF status ON phone_verification_challenge
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION cancel_closed_phone_otp_dispatch();
CREATE TRIGGER cancel_phone_otp_dispatch_on_delete
  BEFORE DELETE ON phone_verification_challenge
  FOR EACH ROW EXECUTE FUNCTION cancel_closed_phone_otp_dispatch();

CREATE FUNCTION protect_phone_otp_dispatch_admission() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF OLD.admitted_at IS NOT NULL AND (
       NEW.admitted_at IS DISTINCT FROM OLD.admitted_at OR NEW.reserved_segments IS DISTINCT FROM OLD.reserved_segments
       OR NEW.reserved_paisa IS DISTINCT FROM OLD.reserved_paisa OR NEW.fence IS DISTINCT FROM OLD.fence
       OR NEW.state IN ('queued', 'claimed', 'canceled')) THEN
    RAISE EXCEPTION 'OTP dispatch admission is immutable' USING ERRCODE = '23514';
  END IF;
  IF OLD.state IS DISTINCT FROM NEW.state THEN
    IF OLD.state IN ('accepted', 'rejected', 'canceled') OR (OLD.state = 'ambiguous' AND OLD.reason <> 'claim_lost') THEN
      RAISE EXCEPTION 'Terminal OTP dispatch is immutable' USING ERRCODE = '23514';
    END IF;
    IF NEW.state = 'admitted' AND OLD.state <> 'claimed' THEN
      RAISE EXCEPTION 'OTP dispatch requires a claim' USING ERRCODE = '23514';
    END IF;
    IF NEW.state IN ('accepted', 'rejected', 'ambiguous')
       AND NOT (NEW.state = 'ambiguous' AND NEW.reason = 'claim_lost'
                AND OLD.state = 'admitted' AND OLD.lease_until <= clock_timestamp())
       AND NOT EXISTS (SELECT 1 FROM public.phone_otp_dispatch_receipt r
                       WHERE r.job_id = OLD.id AND r.fence = OLD.fence
                         AND r.outcome = NEW.state AND r.code = NEW.reason) THEN
      RAISE EXCEPTION 'OTP dispatch outcome requires matching evidence' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF OLD.reason IS DISTINCT FROM NEW.reason AND OLD.state = NEW.state THEN
    RAISE EXCEPTION 'OTP dispatch outcome reason is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION protect_phone_otp_dispatch_admission() FROM PUBLIC;
CREATE TRIGGER enforce_phone_otp_dispatch_admission
  BEFORE UPDATE ON phone_otp_dispatch_job
  FOR EACH ROW EXECUTE FUNCTION protect_phone_otp_dispatch_admission();
