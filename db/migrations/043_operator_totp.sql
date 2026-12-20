-- Up Migration
ALTER TABLE operator_enrollment_authorization ADD COLUMN factor text NOT NULL DEFAULT 'webauthn'
  CHECK (factor IN ('webauthn', 'totp'));

CREATE TABLE operator_totp_credential (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES "user" (id),
  grant_id uuid NOT NULL,
  origin text NOT NULL,
  key_id text NOT NULL CHECK (key_id ~ '^[0-9a-f]{32}$'),
  sealed_secret bytea NOT NULL CHECK (octet_length(sealed_secret) = 49 AND get_byte(sealed_secret, 0) = 1),
  last_step bigint NOT NULL CHECK (last_step >= 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  revoked_at timestamptz CHECK (revoked_at >= created_at),
  UNIQUE (id, user_id, grant_id)
);
CREATE UNIQUE INDEX operator_totp_one_active ON operator_totp_credential (user_id, grant_id) WHERE revoked_at IS NULL;

CREATE FUNCTION protect_operator_totp_state() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF OLD.revoked_at IS NOT NULL OR NEW.last_step < OLD.last_step THEN
    RAISE EXCEPTION 'Invalid operator TOTP state transition' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION protect_operator_totp_state() FROM PUBLIC;
CREATE TRIGGER enforce_operator_totp_state BEFORE UPDATE ON operator_totp_credential
  FOR EACH ROW EXECUTE FUNCTION protect_operator_totp_state();

CREATE TABLE operator_totp_pending (
  user_id text PRIMARY KEY,
  id uuid NOT NULL UNIQUE,
  session_id text NOT NULL,
  grant_id uuid NOT NULL,
  auth_generation integer NOT NULL CHECK (auth_generation >= 0),
  origin text NOT NULL,
  authorization_id uuid REFERENCES operator_enrollment_authorization (id) ON DELETE CASCADE,
  key_id text NOT NULL CHECK (key_id ~ '^[0-9a-f]{32}$'),
  sealed_secret bytea NOT NULL CHECK (octet_length(sealed_secret) = 49 AND get_byte(sealed_secret, 0) = 1),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  FOREIGN KEY (session_id, user_id) REFERENCES "session" (id, "userId") ON DELETE CASCADE,
  FOREIGN KEY (user_id, grant_id) REFERENCES platform_administrator (user_id, grant_id) ON DELETE CASCADE,
  CHECK (expires_at > created_at AND expires_at <= created_at + interval '5 minutes')
);
CREATE INDEX operator_totp_pending_session ON operator_totp_pending (session_id);
CREATE INDEX operator_totp_pending_authorization ON operator_totp_pending (authorization_id);

CREATE TABLE operator_totp_recovery (
  credential_id uuid NOT NULL REFERENCES operator_totp_credential (id),
  digest bytea NOT NULL CHECK (octet_length(digest) = 32),
  PRIMARY KEY (credential_id, digest)
);

-- One assurance row per Better Auth session, including across factors.
ALTER TABLE operator_assurance ALTER COLUMN credential_id DROP NOT NULL;
ALTER TABLE operator_assurance
  ADD COLUMN totp_credential_id uuid,
  ADD COLUMN recovery boolean NOT NULL DEFAULT false,
  ADD COLUMN verification_origin text,
  ADD FOREIGN KEY (totp_credential_id, user_id, grant_id) REFERENCES operator_totp_credential (id, user_id, grant_id),
  ADD CHECK (num_nonnulls(credential_id, totp_credential_id) = 1),
  ADD CHECK (totp_credential_id IS NULL OR verification_origin IS NOT NULL),
  ADD CHECK (NOT recovery OR totp_credential_id IS NOT NULL);

CREATE OR REPLACE FUNCTION invalidate_rotated_operator_grant() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF (OLD.user_id, OLD.grant_id) IS DISTINCT FROM (NEW.user_id, NEW.grant_id) THEN
    DELETE FROM public.operator_assurance WHERE user_id = OLD.user_id AND grant_id = OLD.grant_id;
    DELETE FROM public.operator_ceremony WHERE user_id = OLD.user_id AND grant_id = OLD.grant_id;
    DELETE FROM public.operator_totp_pending WHERE user_id = OLD.user_id AND grant_id = OLD.grant_id;
    DELETE FROM public.operator_enrollment_authorization WHERE user_id = OLD.user_id AND grant_id = OLD.grant_id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION invalidate_changed_operator_generation() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  DELETE FROM public.operator_assurance WHERE user_id = NEW.id;
  DELETE FROM public.operator_ceremony WHERE user_id = NEW.id;
  DELETE FROM public.operator_totp_pending WHERE user_id = NEW.id;
  DELETE FROM public.operator_enrollment_authorization WHERE user_id = NEW.id;
  RETURN NEW;
END;
$$;

-- The BEFORE UPDATE trigger advances the generation on status and verification changes.
-- PostgreSQL UPDATE OF would only fire when the generation appears in the original SET list.
DROP TRIGGER clear_changed_operator_generation ON "user";
CREATE TRIGGER clear_changed_operator_generation AFTER UPDATE ON "user"
  FOR EACH ROW WHEN (OLD.decision_auth_generation IS DISTINCT FROM NEW.decision_auth_generation)
  EXECUTE FUNCTION invalidate_changed_operator_generation();

ALTER TABLE transactional_email DROP CONSTRAINT transactional_email_kind_check;
ALTER TABLE transactional_email ADD CONSTRAINT transactional_email_kind_check CHECK (
  kind IN ('verify', 'reset', 'email_change', 'email_change_requested', 'email_changed',
           'phone_change_requested', 'phone_changed', 'password_changed', 'invitation', 'operator_authenticator_activity')
);

-- Down Migration
-- Forward-only authentication state. Use a verified restore for schema recovery.
