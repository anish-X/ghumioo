-- Up Migration
ALTER TABLE public.travel_opportunity_consent
  ADD COLUMN hosted_tours_generation integer REFERENCES public.hosted_tours_pilot_authority(generation),
  ADD COLUMN hosted_anchor_key text,
  ADD COLUMN hosted_anchor_revision integer,
  ADD FOREIGN KEY (hosted_anchor_key, hosted_anchor_revision)
    REFERENCES public.geographic_place(place_key, revision) MATCH FULL,
  ADD CHECK (
    (hosted_tours_generation IS NULL AND hosted_anchor_key IS NULL)
    OR (hosted_tours_generation IS NOT NULL AND hosted_anchor_key IS NOT NULL
      AND policy_version = 'travel-opportunity-package-v1')
  );

CREATE OR REPLACE FUNCTION public.create_consumer_package_scope() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tour uuid;
BEGIN
  IF NEW.hosted_tours_generation IS NULL
     AND current_database() <> 'ghumioo_demo' AND right(current_database(),5) <> '_test' THEN
    RAISE EXCEPTION 'Package scope requires an isolated fixture database' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.travel_request
    WHERE (id,revision,customer_id,status) = (NEW.request_id,NEW.revision,NEW.granted_by,'submitted') FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Package consent must belong to the current submitted revision' USING ERRCODE = '23514';
  END IF;
  SELECT line_id INTO tour FROM public.travel_request_service
    WHERE (request_id,revision,category_id) = (NEW.request_id,NEW.revision,'tours-experiences');
  IF tour IS NULL OR EXISTS (SELECT 1 FROM public.travel_request_service
    WHERE (request_id,revision) = (NEW.request_id,NEW.revision) AND NOT public.consumer_quote_category(category_id)) THEN
    RAISE EXCEPTION 'Package scope requires Tours and supported constituent services' USING ERRCODE = '23514';
  END IF;
  IF NEW.hosted_tours_generation IS NULL THEN
    INSERT INTO public.consumer_package_scope(request_id,revision,tour_line_id) VALUES (NEW.request_id,NEW.revision,tour);
  END IF;
  RETURN NEW;
END
$$;

-- A hosted revision is immutable as soon as its consent commits, even before
-- a separately authorized operator creates its scope.
CREATE OR REPLACE FUNCTION public.freeze_consumer_package_revision() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE affected_request uuid;
DECLARE affected_revision integer;
BEGIN
  affected_request := CASE WHEN TG_OP = 'DELETE' THEN OLD.request_id ELSE NEW.request_id END;
  affected_revision := CASE WHEN TG_OP = 'DELETE' THEN OLD.revision ELSE NEW.revision END;
  PERFORM 1 FROM public.travel_request WHERE id = affected_request FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.consumer_package_scope WHERE (request_id,revision) = (affected_request,affected_revision))
    OR EXISTS (SELECT 1 FROM public.travel_opportunity_consent
      WHERE (request_id,revision,policy_version) = (affected_request,affected_revision,'travel-opportunity-package-v1')
        AND hosted_tours_generation IS NOT NULL) THEN
    RAISE EXCEPTION 'Package revision and members are immutable' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' AND (OLD.request_id,OLD.revision) IS DISTINCT FROM (affected_request,affected_revision) THEN
    RAISE EXCEPTION 'Request revision keys are immutable' USING ERRCODE = '23514';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END
$$;

CREATE FUNCTION public.protect_hosted_tours_package_consent() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP <> 'UPDATE' OR OLD.withdrawn_at IS NOT NULL OR NEW.withdrawn_at IS NULL
    OR (to_jsonb(NEW) - 'withdrawn_at') IS DISTINCT FROM (to_jsonb(OLD) - 'withdrawn_at') THEN
    RAISE EXCEPTION 'Hosted Tours consent can only be withdrawn once' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.protect_hosted_tours_package_consent() FROM PUBLIC;
CREATE TRIGGER protect_hosted_tours_package_consent BEFORE UPDATE OR DELETE ON public.travel_opportunity_consent
  FOR EACH ROW WHEN (OLD.hosted_tours_generation IS NOT NULL)
  EXECUTE FUNCTION public.protect_hosted_tours_package_consent();

-- The hosted submission transaction records consent and provenance without
-- creating a package scope. Only this function can set the hosted binding.
CREATE FUNCTION public.record_hosted_tours_package_consent(
  target_request uuid, target_revision integer, owner_session text,
  approved_profile text, approved_generation integer, approved_fingerprint text,
  start_key text, start_revision integer, consent_expiry timestamptz
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '5s' AS $$
DECLARE owner_id text;
BEGIN
  SELECT q.customer_id INTO owner_id
    FROM public.travel_request q JOIN public.travel_request_revision r ON (r.request_id,r.revision) = (q.id,q.revision)
   WHERE (q.id,q.revision,q.status) = (target_request,target_revision,'submitted')
     AND r.starting_location_id = start_key AND r.starting_location = ''
   FOR UPDATE OF q;
  IF NOT FOUND THEN RETURN false; END IF;

  PERFORM 1 FROM public."user" u JOIN public.user_contact c ON c.user_id=u.id
    JOIN public."session" s ON s."userId"=u.id
   WHERE u.id=owner_id AND u.status='active' AND u."emailVerified"
     AND c.phone_verified_at IS NOT NULL AND c.phone_e164 IS NOT NULL
     AND s.id=owner_session AND s."expiresAt">clock_timestamp()
   FOR SHARE OF u,c,s;
  IF NOT FOUND THEN RETURN false; END IF;

  PERFORM 1 FROM public.geographic_place p WHERE (p.place_key,p.revision)=(start_key,start_revision)
    AND p.verified_at <= clock_timestamp() AND p.retired_at IS NULL AND p.verification_status='verified'
    AND p.provenance <> 'reviewed-synthetic-fixture' AND p.accuracy_basis <> 'unknown' AND NOT p.is_broad_centroid
    AND p.precision_metres > 0 AND p.precision_metres <= 1000
    FOR SHARE;
  IF NOT FOUND OR NOT public.lock_hosted_tours_pilot_authority(approved_profile,approved_generation,approved_fingerprint)
    OR consent_expiry IS NULL OR consent_expiry <= clock_timestamp() THEN RETURN false; END IF;

  INSERT INTO public.travel_opportunity_consent
    (request_id,revision,policy_version,granted_by,granted_at,expires_at,hosted_tours_generation,hosted_anchor_key,hosted_anchor_revision)
  VALUES (target_request,target_revision,'travel-opportunity-package-v1',owner_id,clock_timestamp(),consent_expiry,
    approved_generation,start_key,start_revision);
  INSERT INTO public.audit_event(actor_id,action,resource_type,resource_id,metadata)
  VALUES (owner_id,'opportunity_consent.granted','opportunity_consent',target_request::text,
    jsonb_build_object('revision',target_revision,'policy','travel-opportunity-package-v1',
      'pilotProfileId',approved_profile,'pilotGeneration',approved_generation,
      'anchorKey',start_key,'anchorRevision',start_revision,'sharingConsent','hosted-tours-sharing-v1'));
  RETURN true;
END
$$;
REVOKE ALL ON FUNCTION public.record_hosted_tours_package_consent(uuid,integer,text,text,integer,text,text,integer,timestamptz) FROM PUBLIC;

-- These grants are issued and revoked by the maintenance owner. Platform
-- grant rotation or account generation changes invalidate the designation.
CREATE TABLE public.hosted_tours_package_scope_grant (
  pilot_generation integer NOT NULL REFERENCES public.hosted_tours_pilot_authority(generation),
  operator_id text NOT NULL REFERENCES public."user"(id),
  operator_grant_id uuid NOT NULL,
  operator_auth_generation integer NOT NULL CHECK (operator_auth_generation >= 0),
  provisioned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  provisioned_by name NOT NULL DEFAULT session_user,
  revoked_at timestamptz,
  revoked_by name,
  PRIMARY KEY (pilot_generation,operator_id),
  CHECK ((revoked_at IS NULL) = (revoked_by IS NULL)),
  CHECK (revoked_at IS NULL OR revoked_at >= provisioned_at)
);
REVOKE ALL ON public.hosted_tours_package_scope_grant FROM PUBLIC;

CREATE FUNCTION public.provision_hosted_tours_package_scope_grant(target_generation integer, target_operator text)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp SET lock_timeout = '5s' AS $$
BEGIN
  INSERT INTO public.hosted_tours_package_scope_grant
    (pilot_generation,operator_id,operator_grant_id,operator_auth_generation)
  SELECT a.generation,u.id,p.grant_id,u.decision_auth_generation
    FROM public."user" u JOIN public.platform_administrator p ON p.user_id=u.id
    JOIN public.hosted_tours_pilot_authority a ON a.generation=target_generation
   WHERE u.id=target_operator AND u.status='active' AND u."emailVerified" AND a.state='active'
     AND NOT EXISTS (SELECT 1 FROM public.organization_membership m WHERE m.user_id=u.id AND m.status='active')
   FOR SHARE OF u,p,a;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The operator or pilot authority is unavailable' USING ERRCODE = '42501';
  END IF;
END
$$;
REVOKE ALL ON FUNCTION public.provision_hosted_tours_package_scope_grant(integer,text) FROM PUBLIC;

CREATE FUNCTION public.revoke_hosted_tours_package_scope_grant(target_generation integer, target_operator text)
RETURNS void LANGUAGE sql SET search_path = pg_catalog, pg_temp SET lock_timeout = '5s' AS $$
  UPDATE public.hosted_tours_package_scope_grant SET revoked_at=clock_timestamp(),revoked_by=session_user
  WHERE (pilot_generation,operator_id)=(target_generation,target_operator) AND revoked_at IS NULL;
$$;
REVOKE ALL ON FUNCTION public.revoke_hosted_tours_package_scope_grant(integer,text) FROM PUBLIC;

CREATE FUNCTION public.lock_hosted_tours_package_scope_grant(
  target_generation integer, target_operator text, platform_grant uuid, auth_generation integer
) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '5s' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.hosted_tours_package_scope_grant g
     WHERE (g.pilot_generation,g.operator_id,g.operator_grant_id,g.operator_auth_generation)
       =(target_generation,target_operator,platform_grant,auth_generation) AND g.revoked_at IS NULL
     FOR SHARE
  );
$$;
REVOKE ALL ON FUNCTION public.lock_hosted_tours_package_scope_grant(integer,text,uuid,integer) FROM PUBLIC;

-- A distinct mutation, with no fixture bypass. It accepts the actual operator
-- session and locks live authority, provenance, consent and assurance.
CREATE FUNCTION public.materialize_hosted_tours_package_scope(
  target_request uuid, target_revision integer, operator_session text,
  approved_profile text, approved_generation integer, approved_fingerprint text,
  start_key text, start_revision integer
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '5s' AS $$
DECLARE acting_operator text;
DECLARE platform_grant uuid;
DECLARE acting_auth_generation integer;
DECLARE assurance_until timestamptz;
DECLARE owner_id text;
DECLARE consent_until timestamptz;
DECLARE tour uuid;
BEGIN
  SELECT u.id,p.grant_id,u.decision_auth_generation INTO acting_operator,platform_grant,acting_auth_generation
    FROM public."session" s JOIN public."user" u ON u.id=s."userId"
    JOIN public.platform_administrator p ON p.user_id=u.id
   WHERE s.id=operator_session AND s."expiresAt">clock_timestamp() AND u.status='active' AND u."emailVerified"
     AND NOT EXISTS (SELECT 1 FROM public.organization_membership m WHERE m.user_id=u.id AND m.status='active')
   FOR SHARE OF s,u,p;
  IF NOT FOUND OR NOT public.lock_hosted_tours_package_scope_grant(approved_generation,acting_operator,platform_grant,acting_auth_generation) THEN
    RETURN false;
  END IF;

  SELECT q.customer_id INTO owner_id FROM public.travel_request q
    WHERE (q.id,q.revision,q.status)=(target_request,target_revision,'submitted') FOR UPDATE;
  IF NOT FOUND OR owner_id=acting_operator THEN RETURN false; END IF;

  PERFORM 1 FROM public."user" u JOIN public.user_contact c ON c.user_id=u.id
   WHERE u.id=owner_id AND u.status='active' AND u."emailVerified" AND c.phone_e164 IS NOT NULL
     AND c.phone_verified_at IS NOT NULL
   FOR SHARE OF u,c;
  IF NOT FOUND THEN RETURN false; END IF;

  SELECT least(c.expires_at, (
    SELECT min(public.consumer_line_deadline(q.updated_at,r.departure_date,l.service_schedule))
      FROM public.travel_request_service l WHERE (l.request_id,l.revision)=(q.id,q.revision)
  )) INTO consent_until
    FROM public.travel_opportunity_consent c
    JOIN public.travel_request q ON (q.id,q.revision)=(c.request_id,c.revision)
    JOIN public.travel_request_revision r ON (r.request_id,r.revision)=(q.id,q.revision)
   WHERE (c.request_id,c.revision,c.policy_version,c.granted_by)=(target_request,target_revision,'travel-opportunity-package-v1',owner_id)
     AND (c.hosted_tours_generation,c.hosted_anchor_key,c.hosted_anchor_revision)=(approved_generation,start_key,start_revision)
     AND c.withdrawn_at IS NULL
   FOR SHARE OF c;
  IF NOT FOUND THEN RETURN false; END IF;

  PERFORM 1 FROM public.geographic_place WHERE (place_key,revision)=(start_key,start_revision) FOR SHARE;
  IF NOT FOUND OR NOT public.lock_hosted_tours_pilot_authority(approved_profile,approved_generation,approved_fingerprint) THEN
    RETURN false;
  END IF;

  SELECT least(a.expires_at,a.verified_at+interval '5 minutes',s."expiresAt") INTO assurance_until
    FROM public.operator_assurance a JOIN public.operator_totp_credential t
      ON (t.id,t.user_id,t.grant_id)=(a.totp_credential_id,a.user_id,a.grant_id)
    JOIN public."session" s ON s.id=a.session_id
   WHERE (a.session_id,a.user_id,a.grant_id,a.auth_generation)=(operator_session,acting_operator,platform_grant,acting_auth_generation)
     AND NOT a.recovery AND a.verified_at <= clock_timestamp()
     AND a.verification_origin='https://ghumioo.com' AND t.origin=a.verification_origin AND t.revoked_at IS NULL
   FOR SHARE OF a,t;
  IF NOT FOUND OR assurance_until <= clock_timestamp() OR consent_until <= clock_timestamp()
     OR NOT public.hosted_tours_geographic_evidence(target_request,target_revision,approved_profile,
       approved_generation,approved_fingerprint,start_key,start_revision) THEN RETURN false; END IF;

  SELECT line_id INTO tour FROM public.travel_request_service
    WHERE (request_id,revision,category_id)=(target_request,target_revision,'tours-experiences');
  IF NOT FOUND OR EXISTS (
    SELECT 1 FROM public.travel_request_service l WHERE (l.request_id,l.revision)=(target_request,target_revision)
      AND NOT public.consumer_quote_category(l.category_id)
  ) THEN RETURN false; END IF;

  INSERT INTO public.consumer_package_scope(request_id,revision,tour_line_id)
    VALUES (target_request,target_revision,tour) ON CONFLICT (request_id,revision) DO NOTHING;
  IF FOUND THEN
    INSERT INTO public.audit_event(actor_id,action,resource_type,resource_id,metadata)
    VALUES (acting_operator,'consumer_package_scope.materialized','consumer_package_scope',target_request::text,
      jsonb_build_object('revision',target_revision,'pilotGeneration',approved_generation,'anchorKey',start_key,'anchorRevision',start_revision));
  END IF;
  IF least(assurance_until,consent_until) <= clock_timestamp() THEN
    RAISE EXCEPTION 'Package scope authorization expired' USING ERRCODE = '42501';
  END IF;
  RETURN true;
END
$$;
REVOKE ALL ON FUNCTION public.materialize_hosted_tours_package_scope(uuid,integer,text,text,integer,text,text,integer) FROM PUBLIC;

-- Keep downstream writes closed for hosted admission records even in the
-- disposable test database, including attempted use of a different policy.
CREATE FUNCTION public.guard_hosted_tours_downstream() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE target_revision integer;
BEGIN
  IF TG_TABLE_NAME='geographic_match_job' THEN
    target_revision := NEW.request_revision;
  ELSE
    target_revision := NEW.revision;
  END IF;
  PERFORM 1 FROM public.travel_request WHERE id=NEW.request_id FOR SHARE;
  IF EXISTS (
    SELECT 1 FROM public.travel_opportunity_consent
     WHERE (request_id,revision,policy_version)=(NEW.request_id,target_revision,'travel-opportunity-package-v1')
       AND hosted_tours_generation IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Hosted Tours downstream processing is closed' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.guard_hosted_tours_downstream() FROM PUBLIC;
CREATE TRIGGER hosted_tours_job_boundary BEFORE INSERT ON public.geographic_match_job
  FOR EACH ROW EXECUTE FUNCTION public.guard_hosted_tours_downstream();
CREATE TRIGGER hosted_tours_opportunity_boundary BEFORE INSERT ON public.supplier_opportunity
  FOR EACH ROW EXECUTE FUNCTION public.guard_hosted_tours_downstream();

-- Down Migration
DO $$ BEGIN
  RAISE EXCEPTION 'Hosted Tours package scope admission is forward-only';
END $$;
