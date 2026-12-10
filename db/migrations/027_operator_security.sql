-- Up Migration
-- A reissued or rotated grant has a distinct identity, including for the same account.
ALTER TABLE platform_administrator
  ADD COLUMN grant_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  ADD CONSTRAINT platform_administrator_grant UNIQUE (user_id, grant_id);
ALTER TABLE "session" ADD CONSTRAINT session_identity UNIQUE (id, "userId");

ALTER TABLE audit_event DROP CONSTRAINT audit_event_check;
ALTER TABLE audit_event ADD CONSTRAINT audit_event_check CHECK (
  actor_id IS NOT NULL OR action IN (
    'platform.administrator_bootstrapped',
    'operator.enrollment_authorized',
    'operator.offline_recovery_reset'
  )
);

CREATE TABLE operator_credential (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  credential_id text NOT NULL UNIQUE CHECK (char_length(credential_id) BETWEEN 1 AND 1400),
  user_id text NOT NULL REFERENCES "user" (id),
  grant_id uuid NOT NULL,
  public_key bytea NOT NULL CHECK (octet_length(public_key) BETWEEN 1 AND 8192),
  signature_counter bigint NOT NULL CHECK (signature_counter BETWEEN 0 AND 4294967295),
  device_type text NOT NULL CHECK (device_type IN ('singleDevice', 'multiDevice')),
  backed_up boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  revoked_at timestamptz,
  UNIQUE (id, user_id, grant_id),
  CHECK (NOT backed_up OR device_type = 'multiDevice'),
  CHECK (revoked_at IS NULL OR revoked_at >= created_at)
);
CREATE INDEX operator_active_credential ON operator_credential (user_id, grant_id) WHERE revoked_at IS NULL;

CREATE FUNCTION protect_operator_credential_state() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF OLD.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'Revoked operator credential is immutable' USING ERRCODE = '42501';
  END IF;
  IF (NEW.id, NEW.credential_id, NEW.user_id, NEW.grant_id, NEW.public_key, NEW.device_type, NEW.created_at)
     IS DISTINCT FROM
     (OLD.id, OLD.credential_id, OLD.user_id, OLD.grant_id, OLD.public_key, OLD.device_type, OLD.created_at) THEN
    RAISE EXCEPTION 'Operator credential identity is immutable' USING ERRCODE = '42501';
  END IF;
  IF NEW.signature_counter < OLD.signature_counter THEN
    RAISE EXCEPTION 'Operator credential counter cannot regress' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION protect_operator_credential_state() FROM PUBLIC;
CREATE TRIGGER enforce_operator_credential_state BEFORE UPDATE ON operator_credential
  FOR EACH ROW EXECUTE FUNCTION protect_operator_credential_state();

CREATE TABLE operator_enrollment_authorization (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL UNIQUE,
  grant_id uuid NOT NULL,
  auth_generation integer NOT NULL CHECK (auth_generation >= 0),
  secret_digest bytea NOT NULL UNIQUE CHECK (octet_length(secret_digest) = 32),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  FOREIGN KEY (user_id, grant_id) REFERENCES platform_administrator (user_id, grant_id) ON DELETE CASCADE,
  CHECK (expires_at > created_at AND expires_at <= created_at + interval '15 minutes')
);

CREATE TABLE operator_ceremony (
  session_id text PRIMARY KEY,
  id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  grant_id uuid NOT NULL,
  auth_generation integer NOT NULL CHECK (auth_generation >= 0),
  kind text NOT NULL CHECK (kind IN ('register', 'authenticate')),
  challenge text NOT NULL UNIQUE CHECK (char_length(challenge) BETWEEN 32 AND 128),
  authorization_id uuid,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  FOREIGN KEY (session_id, user_id) REFERENCES "session" (id, "userId") ON DELETE CASCADE,
  FOREIGN KEY (user_id, grant_id) REFERENCES platform_administrator (user_id, grant_id) ON DELETE CASCADE,
  CHECK (authorization_id IS NULL OR kind = 'register'),
  CHECK (expires_at > created_at AND expires_at <= created_at + interval '120 seconds')
);

CREATE TABLE operator_assurance (
  session_id text PRIMARY KEY,
  user_id text NOT NULL,
  grant_id uuid NOT NULL,
  auth_generation integer NOT NULL CHECK (auth_generation >= 0),
  credential_id uuid NOT NULL,
  verified_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  FOREIGN KEY (session_id, user_id) REFERENCES "session" (id, "userId") ON DELETE CASCADE,
  FOREIGN KEY (user_id, grant_id) REFERENCES platform_administrator (user_id, grant_id) ON DELETE CASCADE,
  FOREIGN KEY (credential_id, user_id, grant_id) REFERENCES operator_credential (id, user_id, grant_id),
  CHECK (expires_at > verified_at AND expires_at <= verified_at + interval '30 minutes')
);

CREATE FUNCTION invalidate_rotated_operator_grant() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF (OLD.user_id, OLD.grant_id) IS DISTINCT FROM (NEW.user_id, NEW.grant_id) THEN
    DELETE FROM public.operator_assurance WHERE user_id = OLD.user_id AND grant_id = OLD.grant_id;
    DELETE FROM public.operator_ceremony WHERE user_id = OLD.user_id AND grant_id = OLD.grant_id;
    DELETE FROM public.operator_enrollment_authorization WHERE user_id = OLD.user_id AND grant_id = OLD.grant_id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION invalidate_rotated_operator_grant() FROM PUBLIC;
CREATE TRIGGER clear_rotated_operator_grant BEFORE UPDATE ON platform_administrator
  FOR EACH ROW EXECUTE FUNCTION invalidate_rotated_operator_grant();

CREATE FUNCTION invalidate_changed_operator_generation() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.decision_auth_generation IS DISTINCT FROM OLD.decision_auth_generation THEN
    DELETE FROM public.operator_assurance WHERE user_id = NEW.id;
    DELETE FROM public.operator_ceremony WHERE user_id = NEW.id;
    DELETE FROM public.operator_enrollment_authorization WHERE user_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION invalidate_changed_operator_generation() FROM PUBLIC;
CREATE TRIGGER clear_changed_operator_generation AFTER UPDATE OF decision_auth_generation ON "user"
  FOR EACH ROW EXECUTE FUNCTION invalidate_changed_operator_generation();

-- Row-lock authority without giving the runtime login any UPDATE grant.
CREATE FUNCTION lock_platform_operator(account_id text) RETURNS uuid
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT grant_id FROM public.platform_administrator WHERE user_id = account_id FOR SHARE
$$;
REVOKE ALL ON FUNCTION lock_platform_operator(text) FROM PUBLIC;

CREATE FUNCTION audit_operator_session_deletions() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO public.audit_event (actor_id, action, resource_type, resource_id, metadata)
  SELECT s."userId", 'operator.sessions_revoked', 'user', s."userId", jsonb_build_object('count', count(*))
  FROM removed_operator_sessions s JOIN public.platform_administrator p ON p.user_id = s."userId"
  GROUP BY s."userId";
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION audit_operator_session_deletions() FROM PUBLIC;
CREATE TRIGGER record_operator_session_deletions AFTER DELETE ON "session"
  REFERENCING OLD TABLE AS removed_operator_sessions FOR EACH STATEMENT
  EXECUTE FUNCTION audit_operator_session_deletions();

-- Down Migration
-- Forward-only authentication state. Use a verified restore for schema recovery.
