-- One immutable canary authorization. An empty table means disabled. A protected-staging
-- policy must stay paused. Only loopback rehearsal has executable functions in this release.
CREATE TABLE public.phone_otp_hosted_policy (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  activation_id uuid UNIQUE NOT NULL CHECK (activation_id <> '00000000-0000-0000-0000-000000000000'),
  execution_scope text NOT NULL CHECK (execution_scope IN ('rehearsal', 'protected-staging')),
  database_name name NOT NULL CHECK (database_name = current_database() AND database_name !~* '^[a-z0-9_]+_test$'),
  application_role name NOT NULL,
  worker_role name NOT NULL,
  pause_role name NOT NULL,
  provider text NOT NULL CHECK (provider = 'sparrow'),
  sender text NOT NULL CHECK (sender = 'Demo'),
  template_id text NOT NULL CHECK (template_id = 'ghumioo-mobile-verification'),
  template_version integer NOT NULL CHECK (template_version = 1),
  -- The exact synthetic account ID maps to one canonical mobile number.
  recipients jsonb NOT NULL CHECK (jsonb_typeof(recipients) = 'object' AND recipients <> '{}'::jsonb),
  active_from timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  paused boolean NOT NULL DEFAULT true,
  paused_at timestamptz,
  paused_by name,
  account_attempt_cap integer NOT NULL CHECK (account_attempt_cap BETWEEN 1 AND 100),
  recipient_attempt_cap integer NOT NULL CHECK (recipient_attempt_cap BETWEEN 1 AND 100),
  attempt_cap integer NOT NULL CHECK (attempt_cap BETWEEN 1 AND 1000),
  segment_cap integer NOT NULL CHECK (segment_cap BETWEEN 1 AND 1000),
  paisa_per_segment integer NOT NULL CHECK (paisa_per_segment BETWEEN 1 AND 1000000),
  monetary_cap_paisa bigint NOT NULL CHECK (monetary_cap_paisa >= 0),
  opening_credit_balance integer NOT NULL,
  credit_reserve integer NOT NULL CHECK (credit_reserve >= 0 AND opening_credit_balance >= credit_reserve),
  balance_observed_at timestamptz NOT NULL CHECK (balance_observed_at <= active_from),
  budget_key text NOT NULL DEFAULT (gen_random_uuid()::text || gen_random_uuid()::text),
  CHECK (expires_at > active_from AND expires_at <= active_from + interval '24 hours'),
  CHECK (execution_scope <> 'protected-staging' OR paused),
  CHECK ((paused_at IS NULL AND paused_by IS NULL) OR (paused AND paused_at IS NOT NULL AND paused_by IS NOT NULL)),
  CHECK (application_role <> worker_role AND application_role <> pause_role AND worker_role <> pause_role)
);

CREATE FUNCTION public.protect_phone_otp_hosted_policy() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF jsonb_typeof(NEW.recipients) <> 'object' OR NEW.paused_at IS NOT NULL OR NEW.paused_by IS NOT NULL THEN
      RAISE EXCEPTION 'Invalid OTP activation' USING ERRCODE = '23514';
    END IF;
    IF (SELECT count(*) FROM jsonb_each(NEW.recipients)) > 100 OR EXISTS (
      SELECT 1 FROM jsonb_each(NEW.recipients) recipient
       WHERE length(recipient.key) NOT BETWEEN 1 AND 128 OR jsonb_typeof(recipient.value) <> 'string'
          OR (recipient.value #>> '{}') !~ '^\+9779[678][0-9]{8}$'
    ) THEN
      RAISE EXCEPTION 'Invalid OTP allowlist' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NOT OLD.paused AND NEW.paused AND
     (to_jsonb(NEW) - 'paused') = (to_jsonb(OLD) - 'paused') THEN
    NEW.paused_at := clock_timestamp();
    NEW.paused_by := session_user;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'OTP activation may only be paused' USING ERRCODE = '23514';
END;
$$;
REVOKE ALL ON FUNCTION public.protect_phone_otp_hosted_policy() FROM PUBLIC;
CREATE TRIGGER protect_phone_otp_hosted_policy BEFORE INSERT OR UPDATE OR DELETE ON public.phone_otp_hosted_policy
  FOR EACH ROW EXECUTE FUNCTION public.protect_phone_otp_hosted_policy();

-- Zero is the historical fixture scope. Every other scope is bound below on enqueue,
-- admission and receipt. A database name cannot activate the hosted contract.
ALTER TABLE public.phone_otp_dispatch_job
  ADD COLUMN activation_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
  DROP CONSTRAINT phone_otp_dispatch_job_check8,
  ADD CONSTRAINT phone_otp_dispatch_job_scope CHECK (
    (activation_id = '00000000-0000-0000-0000-000000000000') = (current_database() ~* '^[a-z0-9_]+_test$')
  ),
  DROP CONSTRAINT phone_otp_dispatch_job_reason_check,
  ADD CONSTRAINT phone_otp_dispatch_job_reason_check CHECK (reason IN (
    'expired', 'challenge_closed', 'stale_identity', 'invalid_payload', 'recipient_not_authorized',
    'budget_exhausted', 'claim_lost', 'queued', 'authentication', 'insufficient_credits',
    'invalid_destination', 'explicit_rejection', 'timeout', 'connection_lost', 'unrecognized_response',
    'ip_restricted', 'account_unavailable', 'invalid_sender', 'throttled', 'activation_closed'
  )),
  ADD UNIQUE (id, fence, mock_provider, activation_id);

ALTER TABLE public.phone_otp_dispatch_receipt
  ADD COLUMN activation_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
  DROP CONSTRAINT phone_otp_dispatch_receipt_check1,
  DROP CONSTRAINT phone_otp_dispatch_receipt_job_id_fence_mock_provider_fkey,
  ADD FOREIGN KEY (job_id, fence, mock_provider, activation_id)
    REFERENCES public.phone_otp_dispatch_job (id, fence, mock_provider, activation_id);

-- The restricted 034 runtime can still close or delete a challenge even though it
-- receives zero direct dispatch-table privileges on a non-fixture database.
ALTER FUNCTION public.cancel_closed_phone_otp_dispatch() SECURITY DEFINER;
CREATE TRIGGER protect_phone_otp_activation_id
  BEFORE UPDATE OF activation_id ON public.phone_otp_dispatch_job
  FOR EACH ROW WHEN (OLD.activation_id IS DISTINCT FROM NEW.activation_id)
  EXECUTE FUNCTION public.protect_phone_otp_mock_provider();

CREATE INDEX phone_otp_hosted_pending ON public.phone_otp_dispatch_job (activation_id, created_at, id)
  WHERE state = 'queued';

-- Internal helpers are owner-only. Endpoint functions bind the login (session_user)
-- and scope; SECURITY DEFINER current_user is intentionally the migration owner.
CREATE FUNCTION public.phone_otp_rehearsal_policy(p_activation uuid, p_principal text)
RETURNS public.phone_otp_hosted_policy LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog AS $$
  SELECT p FROM public.phone_otp_hosted_policy p
   WHERE p.activation_id = p_activation AND p.execution_scope = 'rehearsal'
     AND p.database_name = current_database() AND inet_server_addr() IN ('127.0.0.1'::inet, '::1'::inet)
     AND session_user = CASE p_principal WHEN 'app' THEN p.application_role
       WHEN 'worker' THEN p.worker_role WHEN 'pause' THEN p.pause_role END
$$;

CREATE FUNCTION public.phone_otp_rehearsal_open(p public.phone_otp_hosted_policy)
RETURNS boolean LANGUAGE sql SET search_path = pg_catalog AS $$
  SELECT coalesce(NOT p.paused AND p.active_from <= clock_timestamp() AND clock_timestamp() < p.expires_at, false)
$$;

CREATE FUNCTION public.phone_otp_rehearsal_recipient(p_activation uuid, p_account text, p_mobile text)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog AS $$
  SELECT coalesce(public.phone_otp_rehearsal_open(p) AND p.recipients ->> p_account = p_mobile, false)
    FROM public.phone_otp_rehearsal_policy(p_activation, 'app') p
$$;

CREATE FUNCTION public.phone_otp_rehearsal_enqueue(p_activation uuid, p_job uuid, p_challenge uuid, p_payload bytea)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  policy public.phone_otp_hosted_policy;
BEGIN
  policy := public.phone_otp_rehearsal_policy(p_activation, 'app');
  IF NOT public.phone_otp_rehearsal_open(policy) OR octet_length(p_payload) IS DISTINCT FROM 34 THEN
    RETURN false;
  END IF;
  INSERT INTO public.phone_otp_dispatch_job
    (id, challenge_id, purpose, account_key, recipient_key, template_id, template_version,
     max_segments, created_at, expires_at, encrypted_payload, mock_provider, activation_id)
  SELECT p_job, c.id, c.purpose,
    sha256(convert_to(policy.budget_key || ':account:' || c.user_id, 'UTF8')),
    sha256(convert_to(policy.budget_key || ':mobile:' || c.phone_e164, 'UTF8')),
    policy.template_id, policy.template_version, 1, c.created_at, c.expires_at, p_payload, policy.provider, policy.activation_id
    FROM public.phone_verification_challenge c
   WHERE c.id = p_challenge AND c.status = 'active' AND c.expires_at > clock_timestamp()
     AND c.created_at >= policy.active_from AND c.max_attempts = 5
     AND c.expires_at = c.created_at + interval '5 minutes'
     AND c.resend_available_at = c.created_at + interval '60 seconds'
     AND c.phone_country = 'NP' AND policy.recipients ->> c.user_id = c.phone_e164
  ON CONFLICT (challenge_id) DO NOTHING;
  RETURN FOUND;
END;
$$;

CREATE FUNCTION public.phone_otp_rehearsal_claim(p_activation uuid)
RETURNS TABLE (id uuid, fence uuid, challenge_id uuid, user_id text, purpose text, phone_e164 text,
  otp_digest bytea, auth_generation integer, phone_generation integer, encrypted_payload bytea, sender text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  policy public.phone_otp_hosted_policy;
BEGIN
  policy := public.phone_otp_rehearsal_policy(p_activation, 'worker');
  IF NOT public.phone_otp_rehearsal_open(policy) THEN RETURN; END IF;
  RETURN QUERY
    WITH candidate AS (
      SELECT j.id FROM public.phone_otp_dispatch_job j
      JOIN public.phone_verification_challenge c ON c.id = j.challenge_id
      WHERE j.activation_id = policy.activation_id AND j.mock_provider = policy.provider
        AND j.state = 'queued' AND j.expires_at > clock_timestamp()
        AND c.status = 'active' AND policy.recipients ->> c.user_id = c.phone_e164
      ORDER BY j.created_at, j.id LIMIT 1 FOR UPDATE OF j SKIP LOCKED
    ), claimed AS (
      UPDATE public.phone_otp_dispatch_job j
         SET state = 'claimed', fence = gen_random_uuid(), lease_until = clock_timestamp() + interval '30 seconds'
        FROM candidate WHERE j.id = candidate.id
      RETURNING j.*
    )
    SELECT j.id, j.fence, c.id, c.user_id, c.purpose, c.phone_e164,
           c.otp_digest, c.auth_generation, c.phone_generation, j.encrypted_payload, policy.sender
      FROM claimed j JOIN public.phone_verification_challenge c ON c.id = j.challenge_id;
END;
$$;

CREATE FUNCTION public.phone_otp_rehearsal_admit(p_activation uuid, p_job uuid, p_fence uuid)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  policy public.phone_otp_hosted_policy;
  job public.phone_otp_dispatch_job;
  challenge public.phone_verification_challenge;
  identity public."user";
  contact public.user_contact;
  account_id text;
  usage record;
  deadline timestamptz;
BEGIN
  policy := public.phone_otp_rehearsal_policy(p_activation, 'worker');
  IF NOT public.phone_otp_rehearsal_open(policy) THEN RETURN NULL; END IF;
  -- The accounting snapshot must advance after acquiring the singleton lock.
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'OTP admission requires read committed' USING ERRCODE = '25001';
  END IF;
  SELECT c.user_id INTO account_id FROM public.phone_otp_dispatch_job j
    JOIN public.phone_verification_challenge c ON c.id = j.challenge_id
   WHERE j.id = p_job AND j.activation_id = p_activation AND j.fence = p_fence AND j.state = 'claimed';
  IF NOT FOUND THEN RETURN NULL; END IF;

  -- Match the auth lifecycle lock order to serialize verification, resend and admission.
  SELECT * INTO identity FROM public."user" WHERE id = account_id FOR UPDATE;
  SELECT * INTO contact FROM public.user_contact WHERE user_id = account_id FOR UPDATE;
  SELECT c.* INTO challenge FROM public.phone_verification_challenge c
    JOIN public.phone_otp_dispatch_job j ON j.challenge_id = c.id WHERE j.id = p_job FOR UPDATE OF c;
  SELECT * INTO job FROM public.phone_otp_dispatch_job
   WHERE id = p_job AND activation_id = p_activation AND fence = p_fence AND state = 'claimed' FOR UPDATE;
  IF NOT FOUND OR challenge.id IS NULL OR identity.id IS NULL OR contact.user_id IS NULL
     OR challenge.user_id <> account_id OR identity.status <> 'active' OR NOT identity."emailVerified" OR challenge.status <> 'active' OR challenge.purpose <> job.purpose
     OR challenge.auth_generation <> identity.decision_auth_generation
     OR challenge.phone_generation <> contact.phone_verification_generation
     OR challenge.expires_at <> job.expires_at OR challenge.phone_country IS DISTINCT FROM 'NP'
     OR challenge.phone_e164 IS DISTINCT FROM (CASE
        WHEN job.purpose = 'verify_phone_change' AND contact.phone_verified_at IS NOT NULL THEN contact.pending_phone_e164
        WHEN job.purpose = 'verify_account_phone' AND contact.phone_verified_at IS NULL THEN contact.phone_e164
        ELSE NULL END)
     OR EXISTS (SELECT 1 FROM public.user_contact u WHERE u.phone_e164 = challenge.phone_e164
                  AND u.phone_verified_at IS NOT NULL AND u.user_id <> account_id)
     OR (job.purpose = 'verify_phone_change' AND EXISTS (
          SELECT 1 FROM public.platform_administrator a WHERE a.user_id = account_id))
  THEN RETURN NULL; END IF;

  SELECT * INTO policy FROM public.phone_otp_hosted_policy WHERE activation_id = p_activation FOR UPDATE;
  IF NOT public.phone_otp_rehearsal_open(policy)
     OR (policy.recipients ->> account_id) IS DISTINCT FROM challenge.phone_e164
     OR job.mock_provider <> policy.provider OR job.template_id <> policy.template_id
     OR job.template_version <> policy.template_version OR job.lease_until <= clock_timestamp()
     OR job.expires_at <= clock_timestamp() THEN RETURN NULL; END IF;

  SELECT count(*) AS attempts, coalesce(sum(j.reserved_segments), 0) AS segments,
         coalesce(sum(j.reserved_paisa), 0) AS paisa,
         count(*) FILTER (WHERE j.account_key = job.account_key) AS account_attempts,
         count(*) FILTER (WHERE j.recipient_key = job.recipient_key) AS recipient_attempts
    INTO usage FROM public.phone_otp_dispatch_job j
   WHERE j.activation_id <> '00000000-0000-0000-0000-000000000000' AND j.admitted_at IS NOT NULL;

  IF usage.attempts >= policy.attempt_cap OR usage.account_attempts >= policy.account_attempt_cap
     OR usage.recipient_attempts >= policy.recipient_attempt_cap
     OR usage.segments + job.max_segments > least(policy.segment_cap, policy.opening_credit_balance - policy.credit_reserve)
     OR usage.paisa + job.max_segments * policy.paisa_per_segment > policy.monetary_cap_paisa
  THEN
    UPDATE public.phone_otp_dispatch_job SET state = 'canceled', reason = 'budget_exhausted',
      fence = NULL, lease_until = NULL, encrypted_payload = NULL WHERE id = p_job;
    RETURN NULL;
  END IF;

  UPDATE public.phone_otp_dispatch_job j SET state = 'admitted', admitted_at = clock_timestamp(),
    lease_until = clock_timestamp() + interval '30 seconds', encrypted_payload = NULL,
    reserved_segments = job.max_segments, reserved_paisa = job.max_segments * policy.paisa_per_segment
   WHERE j.id = p_job AND j.lease_until > clock_timestamp() AND j.expires_at > clock_timestamp()
     AND policy.expires_at > clock_timestamp()
  RETURNING least(j.lease_until, j.expires_at, policy.expires_at) INTO deadline;
  RETURN deadline;
END;
$$;

CREATE FUNCTION public.phone_otp_rehearsal_receipt(p_activation uuid, p_job uuid, p_fence uuid, p_outcome text, p_code text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF (public.phone_otp_rehearsal_policy(p_activation, 'worker')).activation_id IS NULL THEN RETURN false; END IF;
  WITH admitted AS (
    SELECT j.id, j.fence, j.mock_provider, j.lease_until FROM public.phone_otp_dispatch_job j
     WHERE j.id = p_job AND j.activation_id = p_activation AND j.fence = p_fence AND j.state = 'admitted'
     FOR UPDATE
  )
  INSERT INTO public.phone_otp_dispatch_receipt (job_id, fence, activation_id, mock_provider, outcome, code)
  SELECT id, fence, p_activation, mock_provider, p_outcome, p_code FROM admitted
   WHERE lease_until > clock_timestamp() ON CONFLICT (job_id) DO NOTHING;
  RETURN FOUND;
END;
$$;

CREATE FUNCTION public.phone_otp_rehearsal_recover(p_activation uuid)
RETURNS TABLE (settled integer, canceled integer, reclaimed integer, quarantined integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  policy public.phone_otp_hosted_policy;
  lost_ids uuid[];
BEGIN
  policy := public.phone_otp_rehearsal_policy(p_activation, 'worker');
  IF policy.activation_id IS NULL THEN RETURN; END IF;
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'OTP recovery requires read committed' USING ERRCODE = '25001';
  END IF;
  WITH evidenced AS (
    SELECT j.id, r.outcome, r.code FROM public.phone_otp_dispatch_job j
    JOIN public.phone_otp_dispatch_receipt r ON r.job_id = j.id AND r.fence = j.fence AND r.activation_id = j.activation_id
    WHERE j.activation_id = p_activation AND (j.state = 'admitted' OR (j.state = 'ambiguous' AND j.reason = 'claim_lost'))
    ORDER BY j.id LIMIT 100 FOR UPDATE OF j SKIP LOCKED
  )
  UPDATE public.phone_otp_dispatch_job j SET state = e.outcome, reason = e.code, lease_until = NULL
    FROM evidenced e WHERE j.id = e.id;
  GET DIAGNOSTICS settled = ROW_COUNT;

  WITH expired AS (
    SELECT id FROM public.phone_otp_dispatch_job
     WHERE activation_id = p_activation AND state IN ('queued', 'claimed')
       AND (expires_at <= clock_timestamp() OR policy.expires_at <= clock_timestamp() OR policy.paused)
     ORDER BY expires_at, id LIMIT 100 FOR UPDATE SKIP LOCKED
  )
  UPDATE public.phone_otp_dispatch_job j SET state = 'canceled',
    reason = CASE WHEN j.expires_at <= clock_timestamp() THEN 'expired' ELSE 'activation_closed' END,
    encrypted_payload = NULL, fence = NULL, lease_until = NULL FROM expired WHERE j.id = expired.id;
  GET DIAGNOSTICS canceled = ROW_COUNT;

  WITH lost AS (
    SELECT id FROM public.phone_otp_dispatch_job
     WHERE activation_id = p_activation AND state = 'claimed' AND lease_until <= clock_timestamp()
     ORDER BY lease_until, id LIMIT 100 FOR UPDATE SKIP LOCKED
  )
  UPDATE public.phone_otp_dispatch_job j SET state = 'queued', fence = NULL, lease_until = NULL
    FROM lost WHERE j.id = lost.id;
  GET DIAGNOSTICS reclaimed = ROW_COUNT;

  SELECT array_agg(lost.id) INTO lost_ids FROM (
    SELECT id FROM public.phone_otp_dispatch_job
     WHERE activation_id = p_activation AND state = 'admitted' AND lease_until <= clock_timestamp()
     ORDER BY lease_until, id LIMIT 100 FOR UPDATE SKIP LOCKED
  ) lost;
  -- Re-read evidence with the job locked. A receipt that committed before the
  -- lock belongs to settlement, even if it missed this pass's first snapshot.
  UPDATE public.phone_otp_dispatch_job j SET state = 'ambiguous', reason = 'claim_lost', lease_until = NULL
   WHERE j.id = ANY(lost_ids) AND NOT EXISTS (
     SELECT 1 FROM public.phone_otp_dispatch_receipt r WHERE r.job_id = j.id AND r.fence = j.fence
   );
  GET DIAGNOSTICS quarantined = ROW_COUNT;
  RETURN NEXT;
END;
$$;

CREATE FUNCTION public.phone_otp_rehearsal_pause(p_activation uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF (public.phone_otp_rehearsal_policy(p_activation, 'pause')).activation_id IS NULL THEN RETURN false; END IF;
  UPDATE public.phone_otp_hosted_policy SET paused = true WHERE activation_id = p_activation AND NOT paused;
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.phone_otp_rehearsal_policy(uuid,text),
  public.phone_otp_rehearsal_open(public.phone_otp_hosted_policy),
  public.phone_otp_rehearsal_recipient(uuid,text,text), public.phone_otp_rehearsal_enqueue(uuid,uuid,uuid,bytea),
  public.phone_otp_rehearsal_claim(uuid), public.phone_otp_rehearsal_admit(uuid,uuid,uuid),
  public.phone_otp_rehearsal_receipt(uuid,uuid,uuid,text,text), public.phone_otp_rehearsal_recover(uuid),
  public.phone_otp_rehearsal_pause(uuid) FROM PUBLIC;
