-- Up Migration
-- Phase 6.3B.3B.1A: Mandatory Contact and Account Verification
-- (Stage 1 — Local Implementation and Verification Only; zero live SMS/OTP delivery).
-- Preserves all existing users, organizations, memberships, requests, quotations,
-- accepted offers, operator credentials and supplier notification contacts.

-- 1. Authoritative personal account mobile contact & pending replacement state.
-- Legacy accounts without a row (or with phone_e164 IS NULL) remain schema-valid
-- and recoverable without fabricating numbers or applying a destructive NOT NULL.
CREATE TABLE user_contact (
  user_id text PRIMARY KEY REFERENCES "user" (id) ON DELETE CASCADE,
  phone_e164 text CHECK (phone_e164 IS NULL OR phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  phone_country text CHECK (phone_country IS NULL OR phone_country ~ '^[A-Z]{2}$'),
  phone_verified_at timestamptz,
  phone_verification_generation integer NOT NULL DEFAULT 0 CHECK (phone_verification_generation >= 0),
  phone_provenance text NOT NULL DEFAULT 'legacy_missing' CHECK (phone_provenance IN (
    'registration',
    'account_completion',
    'account_replacement',
    'legacy_missing',
    'fixture'
  )),
  pending_phone_e164 text CHECK (pending_phone_e164 IS NULL OR pending_phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  pending_phone_country text CHECK (pending_phone_country IS NULL OR pending_phone_country ~ '^[A-Z]{2}$'),
  pending_phone_requested_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (phone_verified_at IS NULL OR phone_e164 IS NOT NULL),
  CHECK (phone_country IS NULL OR phone_e164 IS NOT NULL),
  CHECK ((pending_phone_e164 IS NULL) = (pending_phone_requested_at IS NULL)),
  CHECK (pending_phone_country IS NULL OR pending_phone_e164 IS NOT NULL),
  CHECK (pending_phone_e164 IS NULL OR phone_e164 IS NULL OR pending_phone_e164 <> phone_e164)
);

-- Concurrency-safe verified mobile uniqueness: at most one verified owner per canonical E.164.
-- Unverified numbers (phone_verified_at IS NULL) and pending replacements never reserve ownership.
CREATE UNIQUE INDEX user_contact_verified_phone_unique
  ON user_contact (phone_e164)
  WHERE phone_verified_at IS NOT NULL;

CREATE FUNCTION protect_user_contact_state() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.user_id <> OLD.user_id OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'User contact identity fields are immutable' USING ERRCODE = '42501';
  END IF;

  IF NEW.phone_verification_generation < OLD.phone_verification_generation THEN
    RAISE EXCEPTION 'Phone verification generation cannot regress' USING ERRCODE = '23514';
  END IF;

  -- Any transition establishing, replacing or revoking verified mobile ownership must
  -- strictly advance phone_verification_generation so stale proofs cannot survive.
  IF (OLD.phone_verified_at IS NULL AND NEW.phone_verified_at IS NOT NULL)
     OR (OLD.phone_verified_at IS NOT NULL AND NEW.phone_verified_at IS NULL)
     OR (OLD.phone_verified_at IS NOT NULL AND NEW.phone_e164 IS DISTINCT FROM OLD.phone_e164) THEN
    IF NEW.phone_verification_generation <= OLD.phone_verification_generation THEN
      RAISE EXCEPTION 'Verified phone ownership transitions must advance phone_verification_generation' USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION protect_user_contact_state() FROM PUBLIC;

CREATE TRIGGER enforce_user_contact_state
  BEFORE UPDATE ON user_contact
  FOR EACH ROW EXECUTE FUNCTION protect_user_contact_state();

-- 2. Compatibility metadata on supplier_notification_contact (Migration 031) so Phase 6.3B.3B.1B
-- can reuse verified personal mobile ownership safely without automatic opt-in or stale grants.
ALTER TABLE supplier_notification_contact
  ADD COLUMN personal_contact_source text NOT NULL DEFAULT 'independent'
    CHECK (personal_contact_source IN ('independent', 'personal_account')),
  ADD COLUMN personal_phone_verification_generation integer
    CHECK (personal_phone_verification_generation IS NULL OR personal_phone_verification_generation >= 0),
  ADD CONSTRAINT supplier_notification_contact_personal_link_check
    CHECK (personal_contact_source <> 'personal_account' OR personal_phone_verification_generation IS NOT NULL);

-- Atomically invalidate linked or matching supplier SMS authorization when a user replaces
-- or revokes their verified personal mobile number. Runs SECURITY DEFINER so runtime_role
-- keeps least-privilege read-only access to supplier_notification_contact contact columns.
CREATE FUNCTION reconcile_supplier_contact_on_personal_phone_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF OLD.phone_verified_at IS NOT NULL AND (
    NEW.phone_e164 IS DISTINCT FROM OLD.phone_e164
    OR NEW.phone_verified_at IS NULL
    OR NEW.phone_verification_generation <> OLD.phone_verification_generation
  ) THEN
    UPDATE public.supplier_notification_contact
       SET sms_verified_at = NULL,
           sms_verification_generation = sms_verification_generation + 1,
           updated_at = clock_timestamp()
     WHERE user_id = NEW.user_id
       AND sms_verified_at IS NOT NULL
       AND (
         personal_contact_source = 'personal_account'
         OR sms_phone_e164 = OLD.phone_e164
       );
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION reconcile_supplier_contact_on_personal_phone_change() FROM PUBLIC;

CREATE TRIGGER sync_supplier_contact_on_personal_phone_change
  AFTER UPDATE ON user_contact
  FOR EACH ROW EXECUTE FUNCTION reconcile_supplier_contact_on_personal_phone_change();

-- 3. Authoritative pending mobile OTP verification challenge.
-- Never stores raw OTP codes; stores only a 32-byte server-secret HMAC-SHA256 digest
-- bound to (challenge_id, user_id, purpose, phone_e164, auth_generation, phone_generation, otp).
CREATE TABLE phone_verification_challenge (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('verify_account_phone', 'verify_phone_change')),
  phone_e164 text NOT NULL CHECK (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  phone_country text CHECK (phone_country IS NULL OR phone_country ~ '^[A-Z]{2}$'),
  otp_digest bytea NOT NULL CHECK (octet_length(otp_digest) = 32),
  auth_generation integer NOT NULL CHECK (auth_generation >= 0),
  phone_generation integer NOT NULL CHECK (phone_generation >= 0),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 10),
  status text NOT NULL DEFAULT 'active' CHECK (status IN (
    'active',
    'verified',
    'exhausted',
    'superseded',
    'invalidated',
    'expired'
  )),
  resend_available_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (expires_at > created_at AND expires_at <= created_at + interval '15 minutes'),
  CHECK (resend_available_at >= created_at),
  CHECK (attempts <= max_attempts),
  CHECK ((status = 'verified') = (consumed_at IS NOT NULL))
);

-- Enforce at most one active OTP challenge per (user_id, purpose).
CREATE UNIQUE INDEX phone_verification_challenge_one_active
  ON phone_verification_challenge (user_id, purpose)
  WHERE status = 'active';

CREATE INDEX phone_verification_challenge_expiry_idx
  ON phone_verification_challenge (expires_at)
  WHERE status = 'active';

CREATE FUNCTION protect_phone_verification_challenge_lifecycle() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF OLD.status <> 'active' THEN
    RAISE EXCEPTION 'Terminal phone verification challenge is immutable' USING ERRCODE = '23514';
  END IF;

  IF NEW.id <> OLD.id
     OR NEW.user_id <> OLD.user_id
     OR NEW.purpose <> OLD.purpose
     OR NEW.phone_e164 <> OLD.phone_e164
     OR NEW.phone_country IS DISTINCT FROM OLD.phone_country
     OR NEW.otp_digest <> OLD.otp_digest
     OR NEW.auth_generation <> OLD.auth_generation
     OR NEW.phone_generation <> OLD.phone_generation
     OR NEW.max_attempts <> OLD.max_attempts
     OR NEW.resend_available_at <> OLD.resend_available_at
     OR NEW.created_at <> OLD.created_at
     OR NEW.expires_at <> OLD.expires_at THEN
    RAISE EXCEPTION 'Phone verification challenge identity fields are immutable' USING ERRCODE = '42501';
  END IF;

  IF NEW.attempts < OLD.attempts THEN
    RAISE EXCEPTION 'Phone verification attempt count cannot regress' USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION protect_phone_verification_challenge_lifecycle() FROM PUBLIC;

CREATE TRIGGER enforce_phone_verification_challenge_lifecycle
  BEFORE UPDATE ON phone_verification_challenge
  FOR EACH ROW EXECUTE FUNCTION protect_phone_verification_challenge_lifecycle();

-- 4. Isolated Stage 1 local-test-only encrypted simulated OTP sink.
-- Restricted strictly to disposable *_test databases; encrypted with AES-256-GCM;
-- never stores plaintext OTP codes; cleared on consumption, superseding, exhaustion or expiry.
CREATE TABLE phone_otp_sim_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  challenge_id uuid NOT NULL UNIQUE REFERENCES phone_verification_challenge (id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('verify_account_phone', 'verify_phone_change')),
  destination_digest bytea NOT NULL CHECK (octet_length(destination_digest) = 32),
  delivery_mode text NOT NULL DEFAULT 'local_simulated' CHECK (delivery_mode = 'local_simulated'),
  simulated boolean NOT NULL DEFAULT true CHECK (simulated = true),
  provider_name text NOT NULL DEFAULT 'simulated-sparrow-otp' CHECK (provider_name = 'simulated-sparrow-otp'),
  encrypted_payload text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  CHECK (expires_at > created_at AND expires_at <= created_at + interval '15 minutes')
);

CREATE INDEX phone_otp_sim_outbox_user_idx
  ON phone_otp_sim_outbox (user_id, created_at DESC);

CREATE FUNCTION protect_phone_otp_sim_outbox() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF right(current_database(), 5) <> '_test' THEN
    RAISE EXCEPTION 'Stage 1 simulated OTP outbox requires an isolated _test database' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.id <> OLD.id
       OR NEW.challenge_id <> OLD.challenge_id
       OR NEW.user_id <> OLD.user_id
       OR NEW.purpose <> OLD.purpose
       OR NEW.destination_digest <> OLD.destination_digest
       OR NEW.delivery_mode <> OLD.delivery_mode
       OR NEW.simulated <> OLD.simulated
       OR NEW.provider_name <> OLD.provider_name
       OR NEW.created_at <> OLD.created_at
       OR NEW.expires_at <> OLD.expires_at THEN
      RAISE EXCEPTION 'Simulated OTP outbox identity fields are immutable' USING ERRCODE = '42501';
    END IF;
    -- Only allow clearing the encrypted payload once the challenge ends.
    IF NEW.encrypted_payload IS NOT NULL AND NEW.encrypted_payload IS DISTINCT FROM OLD.encrypted_payload THEN
      RAISE EXCEPTION 'Simulated OTP outbox payload cannot be rewritten' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION protect_phone_otp_sim_outbox() FROM PUBLIC;

CREATE TRIGGER enforce_phone_otp_sim_outbox
  BEFORE INSERT OR UPDATE ON phone_otp_sim_outbox
  FOR EACH ROW EXECUTE FUNCTION protect_phone_otp_sim_outbox();

-- 5. Extend transactional_email kinds for mobile-change security notifications.
ALTER TABLE transactional_email DROP CONSTRAINT transactional_email_kind_check;
ALTER TABLE transactional_email ADD CONSTRAINT transactional_email_kind_check CHECK (
  kind IN (
    'verify',
    'reset',
    'email_change',
    'email_change_requested',
    'email_changed',
    'phone_change_requested',
    'phone_changed',
    'password_changed',
    'invitation'
  )
);

-- Down Migration
-- Forward-only authentication and contact verification schema. Recover through a verified backup.
