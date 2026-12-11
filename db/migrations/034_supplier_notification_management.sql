-- Up Migration
-- Phase 6.3B.3B.1B: Supplier Notification Management
-- (Stage 1 — Local Implementation and Verification Only; zero live external delivery).
-- Adds:
--   1. Organization-level SMS enablement and single primary SMS recipient designation (`supplier_notification_org_settings`).
--   2. Explicit per-organization recipient personal-mobile SMS consent (`supplier_sms_recipient_consent`).
--   3. Authoritative database-level organization-opportunity SMS deduplication (`supplier_opportunity_sms_reservation`)
--      with deterministic historical upgrade reconciliation preserving all accepted/ambiguous jobs and attempts.
--   4. Tightened SECURITY DEFINER reconciliation triggers (SET search_path = pg_catalog) for personal mobile
--      replacement/revocation, membership revocation/role downgrade, user deactivation, and consent withdrawal.
--   5. Least-privilege operator capability separation (`notification_operator` + `lock_notification_operator`).
--   6. Bounded query indexes for operator notification inspection.

-- 1. Organization-level SMS settings and single primary SMS recipient designation.
-- Existing organizations default to sms_enabled = false and primary_sms_recipient_id = NULL
-- so paid SMS eligibility is never silently enabled without consent and designation.
CREATE TABLE supplier_notification_org_settings (
  organization_id uuid PRIMARY KEY REFERENCES organization (id) ON DELETE CASCADE,
  sms_enabled boolean NOT NULL DEFAULT false,
  primary_sms_recipient_id text REFERENCES "user" (id),
  designation_generation integer NOT NULL DEFAULT 0 CHECK (designation_generation >= 0),
  designated_at timestamptz,
  designated_by text REFERENCES "user" (id),
  updated_by text REFERENCES "user" (id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (organization_id, primary_sms_recipient_id)
    REFERENCES organization_membership (organization_id, user_id),
  CHECK ((primary_sms_recipient_id IS NULL) = (designated_at IS NULL)),
  CHECK (primary_sms_recipient_id IS NULL OR designated_by IS NOT NULL)
);

CREATE INDEX supplier_notification_org_settings_primary_idx
  ON supplier_notification_org_settings (primary_sms_recipient_id)
  WHERE primary_sms_recipient_id IS NOT NULL;

CREATE FUNCTION protect_supplier_notification_org_settings() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NEW.organization_id <> OLD.organization_id OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'Organization notification settings identity fields are immutable' USING ERRCODE = '42501';
  END IF;
  IF NEW.designation_generation < OLD.designation_generation THEN
    RAISE EXCEPTION 'Designation generation cannot regress' USING ERRCODE = '23514';
  END IF;
  IF NEW.primary_sms_recipient_id IS DISTINCT FROM OLD.primary_sms_recipient_id THEN
    IF NEW.designation_generation <= OLD.designation_generation THEN
      RAISE EXCEPTION 'Changing primary_sms_recipient_id must advance designation_generation' USING ERRCODE = '23514';
    END IF;
  END IF;
  NEW.updated_at := pg_catalog.clock_timestamp();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION protect_supplier_notification_org_settings() FROM PUBLIC;

CREATE TRIGGER enforce_supplier_notification_org_settings
  BEFORE UPDATE ON supplier_notification_org_settings
  FOR EACH ROW EXECUTE FUNCTION protect_supplier_notification_org_settings();

-- 2. Explicit organization-scoped recipient consent to reuse verified personal mobile for SMS alerts.
-- Personal mobile verification never automatically opts a member into supplier SMS delivery.
CREATE TABLE supplier_sms_recipient_consent (
  organization_id uuid NOT NULL REFERENCES organization (id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('authorized', 'withdrawn', 'revoked')),
  authorized_at timestamptz,
  revoked_at timestamptz,
  revocation_reason text CHECK (revocation_reason IS NULL OR revocation_reason IN (
    'recipient_withdrew',
    'personal_phone_changed',
    'personal_phone_revoked',
    'membership_revoked',
    'role_ineligible',
    'user_inactive'
  )),
  phone_verification_generation integer NOT NULL DEFAULT 0 CHECK (phone_verification_generation >= 0),
  auth_generation integer NOT NULL DEFAULT 0 CHECK (auth_generation >= 0),
  membership_generation integer NOT NULL DEFAULT 0 CHECK (membership_generation >= 0),
  consent_generation integer NOT NULL DEFAULT 0 CHECK (consent_generation >= 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (organization_id, user_id),
  FOREIGN KEY (organization_id, user_id) REFERENCES organization_membership (organization_id, user_id),
  CHECK (
    (status = 'authorized' AND authorized_at IS NOT NULL AND revoked_at IS NULL AND revocation_reason IS NULL)
    OR (status IN ('withdrawn', 'revoked') AND revoked_at IS NOT NULL AND revocation_reason IS NOT NULL)
  )
);

CREATE INDEX supplier_sms_recipient_consent_user_idx
  ON supplier_sms_recipient_consent (user_id)
  WHERE status = 'authorized';

CREATE FUNCTION protect_supplier_sms_recipient_consent() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NEW.organization_id <> OLD.organization_id
     OR NEW.user_id <> OLD.user_id
     OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'SMS recipient consent identity fields are immutable' USING ERRCODE = '42501';
  END IF;
  IF NEW.consent_generation < OLD.consent_generation THEN
    RAISE EXCEPTION 'Consent generation cannot regress' USING ERRCODE = '23514';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status
     OR NEW.phone_verification_generation IS DISTINCT FROM OLD.phone_verification_generation
     OR NEW.auth_generation IS DISTINCT FROM OLD.auth_generation
     OR NEW.membership_generation IS DISTINCT FROM OLD.membership_generation THEN
    IF NEW.consent_generation <= OLD.consent_generation THEN
      RAISE EXCEPTION 'SMS recipient consent transitions must advance consent_generation' USING ERRCODE = '23514';
    END IF;
  END IF;
  NEW.updated_at := pg_catalog.clock_timestamp();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION protect_supplier_sms_recipient_consent() FROM PUBLIC;

CREATE TRIGGER enforce_supplier_sms_recipient_consent
  BEFORE UPDATE ON supplier_sms_recipient_consent
  FOR EACH ROW EXECUTE FUNCTION protect_supplier_sms_recipient_consent();

-- 3. Authoritative database-level organization-opportunity SMS deduplication invariant.
-- Enforces at most ONE SMS logical notification identity per (opportunity_id, organization_id),
-- independent of recipient replacement, matching replay, or concurrent ingestion.
CREATE TABLE supplier_opportunity_sms_reservation (
  opportunity_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  recipient_id text NOT NULL,
  job_id uuid UNIQUE REFERENCES supplier_notification_job (id),
  designation_generation integer NOT NULL DEFAULT 0 CHECK (designation_generation >= 0),
  consent_generation integer NOT NULL DEFAULT 0 CHECK (consent_generation >= 0),
  phone_verification_generation integer NOT NULL DEFAULT 0 CHECK (phone_verification_generation >= 0),
  delivery_mode text NOT NULL DEFAULT 'local_simulated' CHECK (delivery_mode = 'local_simulated'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (opportunity_id, organization_id),
  FOREIGN KEY (opportunity_id, organization_id) REFERENCES supplier_opportunity (id, organization_id),
  FOREIGN KEY (organization_id, recipient_id) REFERENCES organization_membership (organization_id, user_id)
);

CREATE INDEX supplier_opportunity_sms_reservation_org_idx
  ON supplier_opportunity_sms_reservation (organization_id, created_at DESC);

CREATE FUNCTION protect_supplier_opportunity_sms_reservation() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  matched_job boolean;
BEGIN
  IF pg_catalog.right(pg_catalog.current_database(), 5) <> '_test' THEN
    RAISE EXCEPTION 'Stage 1 SMS opportunity reservations require an isolated _test database' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'DELETE' OR TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'supplier_opportunity_sms_reservation is append-only' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.opportunity_id <> OLD.opportunity_id
       OR NEW.organization_id <> OLD.organization_id
       OR NEW.recipient_id <> OLD.recipient_id
       OR NEW.designation_generation <> OLD.designation_generation
       OR NEW.consent_generation <> OLD.consent_generation
       OR NEW.phone_verification_generation <> OLD.phone_verification_generation
       OR NEW.delivery_mode <> OLD.delivery_mode
       OR NEW.created_at <> OLD.created_at THEN
      RAISE EXCEPTION 'SMS opportunity reservation identity fields are immutable' USING ERRCODE = '42501';
    END IF;
    IF OLD.job_id IS NOT NULL AND NEW.job_id IS DISTINCT FROM OLD.job_id THEN
      RAISE EXCEPTION 'SMS opportunity reservation job_id cannot be reassigned once bound' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.job_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
        FROM public.supplier_notification_job j
       WHERE j.id = NEW.job_id
         AND j.opportunity_id = NEW.opportunity_id
         AND j.organization_id = NEW.organization_id
         AND j.recipient_id = NEW.recipient_id
         AND j.channel = 'sms'
         AND j.delivery_mode = NEW.delivery_mode
    ) INTO matched_job;
    IF NOT matched_job THEN
      RAISE EXCEPTION 'SMS opportunity reservation job_id must reference a matching SMS notification job' USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION protect_supplier_opportunity_sms_reservation() FROM PUBLIC;

CREATE TRIGGER enforce_supplier_opportunity_sms_reservation
  BEFORE INSERT OR UPDATE OR DELETE ON supplier_opportunity_sms_reservation
  FOR EACH ROW EXECUTE FUNCTION protect_supplier_opportunity_sms_reservation();

CREATE TRIGGER reject_truncate_supplier_opportunity_sms_reservation
  BEFORE TRUNCATE ON supplier_opportunity_sms_reservation
  FOR EACH STATEMENT EXECUTE FUNCTION protect_supplier_opportunity_sms_reservation();

-- 4. Extend supplier_notification_job suppression reasons for primary-recipient and consent policies.
ALTER TABLE supplier_notification_job
  DROP CONSTRAINT supplier_notification_job_suppression_reason_check;

ALTER TABLE supplier_notification_job
  ADD CONSTRAINT supplier_notification_job_suppression_reason_check CHECK (
    suppression_reason IS NULL OR suppression_reason IN (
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
      'policy_closed',
      'organization_sms_disabled',
      'no_primary_sms_recipient',
      'not_primary_sms_recipient',
      'recipient_sms_consent_missing',
      'recipient_phone_generation_stale',
      'organization_sms_reservation_mismatch',
      'duplicate_organization_sms_policy'
    )
  );

-- 5. Deterministic historical upgrade strategy for pre-034 multi-recipient simulated SMS jobs.
-- Preserves all historical jobs, attempts, accepted and ambiguous records.
-- Backfills one canonical reservation per (opportunity_id, organization_id) and safely suppresses
-- any remaining undelivered non-canonical pre-034 SMS duplicates.
DO $$
BEGIN
  IF pg_catalog.right(pg_catalog.current_database(), 5) = '_test' THEN
    WITH ranked_sms AS (
      SELECT
        j.id,
        j.opportunity_id,
        j.organization_id,
        j.recipient_id,
        j.delivery_mode,
        j.state,
        row_number() OVER (
          PARTITION BY j.opportunity_id, j.organization_id
          ORDER BY
            CASE j.state
              WHEN 'PROVIDER_ACCEPTED' THEN 1
              WHEN 'AMBIGUOUS' THEN 2
              WHEN 'DISPATCHING' THEN 3
              WHEN 'CLAIMED' THEN 4
              WHEN 'RETRY_SCHEDULED' THEN 5
              WHEN 'PENDING' THEN 6
              WHEN 'FAILED_TERMINAL' THEN 7
              WHEN 'SUPPRESSED' THEN 8
              ELSE 9
            END,
            j.created_at ASC,
            j.id ASC
        ) AS rn
      FROM public.supplier_notification_job j
      WHERE j.channel = 'sms'
    )
    INSERT INTO public.supplier_opportunity_sms_reservation (
      opportunity_id, organization_id, recipient_id, job_id, delivery_mode
    )
    SELECT opportunity_id, organization_id, recipient_id, id, delivery_mode
      FROM ranked_sms
     WHERE rn = 1
    ON CONFLICT (opportunity_id, organization_id) DO NOTHING;

    UPDATE public.supplier_notification_job j
       SET state = 'SUPPRESSED',
           suppression_reason = 'duplicate_organization_sms_policy',
           terminal_outcome = 'SUPPRESSED',
           terminal_at = pg_catalog.clock_timestamp(),
           claim_token = NULL,
           claimed_by = NULL,
           claimed_at = NULL,
           lease_expires_at = NULL
     WHERE j.channel = 'sms'
       AND j.state IN ('PENDING', 'RETRY_SCHEDULED', 'CLAIMED')
       AND EXISTS (
         SELECT 1
           FROM public.supplier_opportunity_sms_reservation r
          WHERE r.opportunity_id = j.opportunity_id
            AND r.organization_id = j.organization_id
            AND r.job_id IS DISTINCT FROM j.id
       );
  END IF;
END;
$$;

-- 6. Strengthen supplier_notification_job lifecycle trigger to require an authoritative
-- supplier_opportunity_sms_reservation row on every new SMS job insert.
CREATE OR REPLACE FUNCTION enforce_supplier_notification_job_lifecycle() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  has_reservation boolean;
BEGIN
  IF pg_catalog.right(pg_catalog.current_database(), 5) <> '_test' THEN
    RAISE EXCEPTION 'Stage 1 supplier notification jobs require an isolated _test database' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.state NOT IN ('PENDING', 'SUPPRESSED') THEN
      RAISE EXCEPTION 'Notification job must start in PENDING or SUPPRESSED state' USING ERRCODE = '23514';
    END IF;
    IF NEW.channel = 'sms' THEN
      SELECT EXISTS (
        SELECT 1
          FROM public.supplier_opportunity_sms_reservation r
         WHERE r.opportunity_id = NEW.opportunity_id
           AND r.organization_id = NEW.organization_id
           AND r.recipient_id = NEW.recipient_id
           AND r.delivery_mode = NEW.delivery_mode
      ) INTO has_reservation;
      IF NOT has_reservation THEN
        RAISE EXCEPTION 'SMS notification job requires a matching organization-opportunity SMS reservation' USING ERRCODE = '23514';
      END IF;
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

  NEW.updated_at := pg_catalog.clock_timestamp();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION enforce_supplier_notification_job_lifecycle() FROM PUBLIC;

-- 7. Tightened SECURITY DEFINER personal-contact sync and automatic revocation triggers.
-- All functions use SET search_path = pg_catalog, explicit schema qualification, and preserve
-- canonical lock ordering:
--   "user" -> user_contact -> supplier_notification_contact -> supplier_sms_recipient_consent -> supplier_notification_org_settings

CREATE FUNCTION sync_supplier_contact_from_verified_personal(
  p_user_id text,
  p_expected_phone_generation integer
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_auth_gen integer;
  v_phone text;
  v_verified_at timestamptz;
  v_phone_gen integer;
BEGIN
  SELECT u.decision_auth_generation
    INTO v_auth_gen
    FROM public."user" u
   WHERE u.id = p_user_id
     AND u.status = 'active'
     AND u."emailVerified"
   FOR SHARE;

  IF v_auth_gen IS NULL THEN
    RETURN false;
  END IF;

  SELECT uc.phone_e164, uc.phone_verified_at, uc.phone_verification_generation
    INTO v_phone, v_verified_at, v_phone_gen
    FROM public.user_contact uc
   WHERE uc.user_id = p_user_id
   FOR SHARE;

  IF v_phone IS NULL OR v_verified_at IS NULL OR v_phone_gen <> p_expected_phone_generation THEN
    RETURN false;
  END IF;

  INSERT INTO public.supplier_notification_contact (
    user_id,
    sms_phone_e164,
    sms_verified_at,
    sms_verification_generation,
    personal_contact_source,
    personal_phone_verification_generation,
    updated_at
  )
  VALUES (
    p_user_id,
    v_phone,
    v_verified_at,
    v_auth_gen,
    'personal_account',
    v_phone_gen,
    pg_catalog.clock_timestamp()
  )
  ON CONFLICT (user_id) DO UPDATE
    SET sms_phone_e164 = EXCLUDED.sms_phone_e164,
        sms_verified_at = EXCLUDED.sms_verified_at,
        sms_verification_generation = EXCLUDED.sms_verification_generation,
        personal_contact_source = 'personal_account',
        personal_phone_verification_generation = EXCLUDED.personal_phone_verification_generation,
        updated_at = pg_catalog.clock_timestamp();

  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION sync_supplier_contact_from_verified_personal(text, integer) FROM PUBLIC;

-- Upgrade Migration 033 reconciliation trigger to strict pg_catalog search_path AND
-- atomically revoke org-scoped SMS consents + clear primary designations on personal phone change/revocation.
CREATE OR REPLACE FUNCTION reconcile_supplier_contact_on_personal_phone_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_reason text;
BEGIN
  IF OLD.phone_verified_at IS NOT NULL AND (
    NEW.phone_e164 IS DISTINCT FROM OLD.phone_e164
    OR NEW.phone_verified_at IS NULL
    OR NEW.phone_verification_generation <> OLD.phone_verification_generation
  ) THEN
    v_reason := CASE WHEN NEW.phone_verified_at IS NULL THEN 'personal_phone_revoked' ELSE 'personal_phone_changed' END;

    UPDATE public.supplier_notification_contact
       SET sms_verified_at = NULL,
           sms_verification_generation = sms_verification_generation + 1,
           updated_at = pg_catalog.clock_timestamp()
     WHERE user_id = NEW.user_id
       AND sms_verified_at IS NOT NULL
       AND (
         personal_contact_source = 'personal_account'
         OR sms_phone_e164 = OLD.phone_e164
       );

    UPDATE public.supplier_sms_recipient_consent
       SET status = 'revoked',
           revoked_at = pg_catalog.clock_timestamp(),
           revocation_reason = v_reason,
           consent_generation = consent_generation + 1,
           updated_at = pg_catalog.clock_timestamp()
     WHERE user_id = NEW.user_id
       AND status = 'authorized';

    UPDATE public.supplier_notification_org_settings
       SET primary_sms_recipient_id = NULL,
           designated_at = NULL,
           designated_by = NULL,
           designation_generation = designation_generation + 1,
           updated_at = pg_catalog.clock_timestamp()
     WHERE organization_id IN (
       SELECT organization_id
         FROM public.supplier_notification_org_settings
        WHERE primary_sms_recipient_id = NEW.user_id
        ORDER BY organization_id
     );
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION reconcile_supplier_contact_on_personal_phone_change() FROM PUBLIC;

-- Reconcile SMS consent and primary designation whenever membership status, role, or generation changes.
CREATE FUNCTION reconcile_sms_designation_on_membership_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_reason text;
BEGIN
  IF NEW.status <> 'active'
     OR NEW.role NOT IN ('owner', 'admin')
     OR NEW.decision_auth_generation <> OLD.decision_auth_generation THEN
    v_reason := CASE
      WHEN NEW.status <> 'active' THEN 'membership_revoked'
      ELSE 'role_ineligible'
    END;

    UPDATE public.supplier_sms_recipient_consent
       SET status = 'revoked',
           revoked_at = pg_catalog.clock_timestamp(),
           revocation_reason = v_reason,
           consent_generation = consent_generation + 1,
           updated_at = pg_catalog.clock_timestamp()
     WHERE organization_id = NEW.organization_id
       AND user_id = NEW.user_id
       AND status = 'authorized';

    UPDATE public.supplier_notification_org_settings
       SET primary_sms_recipient_id = NULL,
           designated_at = NULL,
           designated_by = NULL,
           designation_generation = designation_generation + 1,
           updated_at = pg_catalog.clock_timestamp()
     WHERE organization_id = NEW.organization_id
       AND primary_sms_recipient_id = NEW.user_id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION reconcile_sms_designation_on_membership_change() FROM PUBLIC;

CREATE TRIGGER sync_sms_designation_on_membership_change
  AFTER UPDATE ON organization_membership
  FOR EACH ROW EXECUTE FUNCTION reconcile_sms_designation_on_membership_change();

-- Reconcile SMS consent and primary designation whenever personal account becomes inactive or email unverified.
CREATE FUNCTION reconcile_sms_designation_on_user_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF (OLD.status = 'active' AND NEW.status <> 'active')
     OR (OLD."emailVerified" AND NOT NEW."emailVerified") THEN
    UPDATE public.supplier_sms_recipient_consent
       SET status = 'revoked',
           revoked_at = pg_catalog.clock_timestamp(),
           revocation_reason = 'user_inactive',
           consent_generation = consent_generation + 1,
           updated_at = pg_catalog.clock_timestamp()
     WHERE user_id = NEW.id
       AND status = 'authorized';

    UPDATE public.supplier_notification_org_settings
       SET primary_sms_recipient_id = NULL,
           designated_at = NULL,
           designated_by = NULL,
           designation_generation = designation_generation + 1,
           updated_at = pg_catalog.clock_timestamp()
     WHERE organization_id IN (
       SELECT organization_id
         FROM public.supplier_notification_org_settings
        WHERE primary_sms_recipient_id = NEW.id
        ORDER BY organization_id
     );
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION reconcile_sms_designation_on_user_change() FROM PUBLIC;

CREATE TRIGGER sync_sms_designation_on_user_change
  AFTER UPDATE ON "user"
  FOR EACH ROW EXECUTE FUNCTION reconcile_sms_designation_on_user_change();

-- Clear primary designation atomically whenever recipient consent is withdrawn or revoked.
CREATE FUNCTION reconcile_org_primary_on_consent_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF OLD.status = 'authorized' AND NEW.status <> 'authorized' THEN
    UPDATE public.supplier_notification_org_settings
       SET primary_sms_recipient_id = NULL,
           designated_at = NULL,
           designated_by = NULL,
           designation_generation = designation_generation + 1,
           updated_at = pg_catalog.clock_timestamp()
     WHERE organization_id = NEW.organization_id
       AND primary_sms_recipient_id = NEW.user_id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION reconcile_org_primary_on_consent_change() FROM PUBLIC;

CREATE TRIGGER sync_org_primary_on_consent_change
  AFTER UPDATE ON supplier_sms_recipient_consent
  FOR EACH ROW EXECUTE FUNCTION reconcile_org_primary_on_consent_change();

-- 8. Least-privilege operator capability separation for notification inspection vs AMBIGUOUS resolution.
CREATE TABLE notification_operator (
  user_id text PRIMARY KEY REFERENCES "user" (id),
  auth_generation integer NOT NULL CHECK (auth_generation >= 0),
  can_inspect boolean NOT NULL DEFAULT true,
  can_resolve_ambiguous boolean NOT NULL DEFAULT false,
  granted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (can_inspect OR NOT can_resolve_ambiguous)
);

CREATE FUNCTION lock_notification_operator(account_id text)
RETURNS TABLE (auth_generation integer, can_inspect boolean, can_resolve_ambiguous boolean)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog AS $$
  SELECT o.auth_generation, o.can_inspect, o.can_resolve_ambiguous
    FROM public.notification_operator o
    JOIN public."user" u ON u.id = o.user_id
   WHERE o.user_id = account_id
     AND u.status = 'active'
     AND u."emailVerified"
     AND o.auth_generation = u.decision_auth_generation
   FOR SHARE OF o
$$;
REVOKE ALL ON FUNCTION lock_notification_operator(text) FROM PUBLIC;

-- 9. Bounded query indexes for operator notification dashboard inspection.
CREATE INDEX supplier_notification_job_opp_idx
  ON supplier_notification_job (opportunity_id, created_at DESC, id);

CREATE INDEX supplier_notification_job_created_idx
  ON supplier_notification_job (created_at DESC, id);

CREATE INDEX supplier_notification_job_reason_idx
  ON supplier_notification_job (suppression_reason, last_failure_code, created_at DESC)
  WHERE suppression_reason IS NOT NULL OR last_failure_code IS NOT NULL;

-- Down Migration
-- Forward-only notification management schema. Recover through a verified backup.
