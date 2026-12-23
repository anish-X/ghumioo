-- Up Migration
CREATE TABLE public.hosted_tours_pilot_authority (
  generation integer PRIMARY KEY CHECK (generation > 0),
  profile_id text NOT NULL CHECK (profile_id ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
  configuration_fingerprint text NOT NULL CHECK (configuration_fingerprint ~ '^[0-9a-f]{64}$'),
  state text NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'revoked')),
  provisioned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  provisioned_by name NOT NULL DEFAULT SESSION_USER,
  revoked_at timestamptz,
  revoked_by name,
  CHECK (
    (state = 'active' AND revoked_at IS NULL AND revoked_by IS NULL)
    OR (state = 'revoked' AND revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revoked_at >= provisioned_at)
  )
);

CREATE UNIQUE INDEX hosted_tours_pilot_one_active_generation
  ON public.hosted_tours_pilot_authority ((true)) WHERE state = 'active';

REVOKE ALL ON public.hosted_tours_pilot_authority FROM PUBLIC;

-- Preserve the approved configuration and maintenance audit for every generation.
CREATE FUNCTION public.protect_hosted_tours_pilot_authority() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Hosted Tours pilot authority history cannot be deleted' USING ERRCODE = '23514';
  END IF;
  IF OLD.state <> 'active' OR NEW.state <> 'revoked' OR
     (OLD.generation, OLD.profile_id, OLD.configuration_fingerprint, OLD.provisioned_at, OLD.provisioned_by)
       IS DISTINCT FROM
     (NEW.generation, NEW.profile_id, NEW.configuration_fingerprint, NEW.provisioned_at, NEW.provisioned_by) THEN
    RAISE EXCEPTION 'Hosted Tours pilot authority can only transition from active to revoked' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_hosted_tours_pilot_authority() FROM PUBLIC;

CREATE TRIGGER protect_hosted_tours_pilot_authority
  BEFORE UPDATE OR DELETE ON public.hosted_tours_pilot_authority
  FOR EACH ROW EXECUTE FUNCTION public.protect_hosted_tours_pilot_authority();

-- The caller must use this function inside the same transaction as its admission writes.
-- Row locking requires UPDATE privilege, so expose only a boolean through a definer.
CREATE FUNCTION public.lock_hosted_tours_pilot_authority(
  requested_profile text, requested_generation integer, requested_fingerprint text
) RETURNS boolean
  LANGUAGE sql VOLATILE SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp
  SET lock_timeout = '5s' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.hosted_tours_pilot_authority AS authority
     WHERE authority.generation = requested_generation
       AND authority.profile_id = requested_profile
       AND authority.configuration_fingerprint = requested_fingerprint
       AND authority.state = 'active'
     FOR SHARE OF authority
  );
$$;

REVOKE ALL ON FUNCTION public.lock_hosted_tours_pilot_authority(text, integer, text) FROM PUBLIC;

-- Maintenance invoker only. The table lock serializes generation allocation.
CREATE FUNCTION public.provision_hosted_tours_pilot_authority(
  new_profile text, new_generation integer, new_fingerprint text
) RETURNS void
  LANGUAGE plpgsql
  SET search_path = pg_catalog, pg_temp
  SET lock_timeout = '5s' AS $$
BEGIN
  LOCK TABLE public.hosted_tours_pilot_authority IN SHARE ROW EXCLUSIVE MODE;
  IF new_generation <= (SELECT max(generation) FROM public.hosted_tours_pilot_authority) THEN
    RAISE EXCEPTION 'Hosted Tours pilot approval requires a new generation' USING ERRCODE = '23514';
  END IF;
  INSERT INTO public.hosted_tours_pilot_authority (profile_id, generation, configuration_fingerprint)
  VALUES (new_profile, new_generation, new_fingerprint);
END;
$$;

REVOKE ALL ON FUNCTION public.provision_hosted_tours_pilot_authority(text, integer, text) FROM PUBLIC;

-- The state and protected maintenance audit are written together. A repeat returns
-- the original timestamp and leaves the original revoker in place.
CREATE FUNCTION public.revoke_hosted_tours_pilot_authority(
  target_profile text, target_generation integer
) RETURNS timestamptz
  LANGUAGE plpgsql
  SET search_path = pg_catalog, pg_temp
  SET lock_timeout = '5s' AS $$
DECLARE
  existing_revocation timestamptz;
BEGIN
  SELECT revoked_at INTO existing_revocation
    FROM public.hosted_tours_pilot_authority
   WHERE profile_id = target_profile AND generation = target_generation
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Hosted Tours pilot generation does not exist' USING ERRCODE = 'P0002';
  END IF;
  IF existing_revocation IS NOT NULL THEN
    RETURN existing_revocation;
  END IF;
  UPDATE public.hosted_tours_pilot_authority
     SET state = 'revoked', revoked_at = clock_timestamp(), revoked_by = SESSION_USER
   WHERE profile_id = target_profile AND generation = target_generation
   RETURNING revoked_at INTO existing_revocation;
  RETURN existing_revocation;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_hosted_tours_pilot_authority(text, integer) FROM PUBLIC;

-- Down Migration
DO $$ BEGIN
  RAISE EXCEPTION 'Hosted Tours pilot authority history is forward-only';
END $$;
