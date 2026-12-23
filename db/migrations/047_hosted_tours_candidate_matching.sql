-- Up Migration
-- A dedicated policy keeps older workers and all issuance paths outside the
-- candidate queue. The existing job, lease, scope and candidate keys remain.
CREATE TABLE public.hosted_tours_matching_grant (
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
REVOKE ALL ON public.hosted_tours_matching_grant FROM PUBLIC;

CREATE FUNCTION public.provision_hosted_tours_matching_grant(target_generation integer, target_operator text)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp SET lock_timeout = '5s' AS $$
BEGIN
  INSERT INTO public.hosted_tours_matching_grant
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
REVOKE ALL ON FUNCTION public.provision_hosted_tours_matching_grant(integer,text) FROM PUBLIC;

CREATE FUNCTION public.revoke_hosted_tours_matching_grant(target_generation integer, target_operator text)
RETURNS void LANGUAGE sql SET search_path = pg_catalog, pg_temp SET lock_timeout = '5s' AS $$
  UPDATE public.hosted_tours_matching_grant SET revoked_at=clock_timestamp(),revoked_by=session_user
  WHERE (pilot_generation,operator_id)=(target_generation,target_operator) AND revoked_at IS NULL;
$$;
REVOKE ALL ON FUNCTION public.revoke_hosted_tours_matching_grant(integer,text) FROM PUBLIC;

CREATE FUNCTION public.lock_hosted_tours_matching_grant(
  target_generation integer, target_operator text, platform_grant uuid, auth_generation integer
) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '5s' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.hosted_tours_matching_grant g
     WHERE (g.pilot_generation,g.operator_id,g.operator_grant_id,g.operator_auth_generation)
       =(target_generation,target_operator,platform_grant,auth_generation) AND g.revoked_at IS NULL
     FOR SHARE
  );
$$;
REVOKE ALL ON FUNCTION public.lock_hosted_tours_matching_grant(integer,text,uuid,integer) FROM PUBLIC;

ALTER TABLE public.audit_event DROP CONSTRAINT audit_event_check;
ALTER TABLE public.audit_event ADD CONSTRAINT audit_event_check CHECK (
  actor_id IS NOT NULL OR action IN ('platform.administrator_bootstrapped','operator.enrollment_authorized',
    'operator.offline_recovery_reset','geographic_match.claimed','geographic_match.completed','geographic_match.closed')
);

CREATE FUNCTION public.protect_hosted_tours_matching_audit() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF current_user <> pg_get_userbyid((SELECT relowner FROM pg_class WHERE oid='public.geographic_match_job'::regclass)) THEN
    RAISE EXCEPTION 'Hosted matching audit requires the protected database operation' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.protect_hosted_tours_matching_audit() FROM PUBLIC;
CREATE TRIGGER protect_hosted_tours_matching_audit BEFORE INSERT ON public.audit_event
  FOR EACH ROW WHEN (NEW.action IN ('geographic_match.admitted','geographic_match.claimed','geographic_match.completed','geographic_match.closed'))
  EXECUTE FUNCTION public.protect_hosted_tours_matching_audit();

ALTER TABLE public.geographic_match_job
  ADD COLUMN hosted_generation integer,
  ADD COLUMN hosted_operator_id text,
  ADD FOREIGN KEY (hosted_generation, hosted_operator_id)
    REFERENCES public.hosted_tours_matching_grant(pilot_generation,operator_id) MATCH FULL,
  ADD CHECK (
    (policy = 'hosted-tours-candidates-v1' AND hosted_generation IS NOT NULL
      AND mode = 'shadow' AND anchor_key IS NOT NULL AND anchor_revision IS NOT NULL AND alternate_key IS NULL)
    OR (policy <> 'hosted-tours-candidates-v1' AND hosted_generation IS NULL)
  );

ALTER TABLE public.geographic_match_job DROP CONSTRAINT geographic_match_job_policy_pair;
ALTER TABLE public.geographic_match_job ADD CONSTRAINT geographic_match_job_policy_pair CHECK (
  (policy,consent_policy) IN (
    ('origin-50000-wgs84-fixture-v1','travel-opportunity-test-v1'),
    ('service-50000-wgs84-fixture-v2','travel-opportunity-service-v2'),
    ('package-50000-wgs84-fixture-v1','travel-opportunity-package-v1'),
    ('service-50000-wgs84-real-v1','travel-opportunity-service-v2'),
    ('package-50000-wgs84-real-v1','travel-opportunity-package-v1'),
    ('hosted-tours-candidates-v1','travel-opportunity-package-v1')
  )
  AND (consent_policy <> 'travel-opportunity-package-v1' OR category_id='tours-experiences')
  AND (policy NOT IN ('service-50000-wgs84-real-v1','package-50000-wgs84-real-v1')
    OR (anchor_key IS NOT NULL AND anchor_revision IS NOT NULL))
);

-- Keep existing fixture SQL and grants. The runtime and older artifacts
-- cannot read or write hosted rows directly through either base table.
ALTER TABLE public.geographic_match_job ENABLE ROW LEVEL SECURITY;
CREATE POLICY geographic_fixture_jobs ON public.geographic_match_job
  USING (policy <> 'hosted-tours-candidates-v1') WITH CHECK (policy <> 'hosted-tours-candidates-v1');
ALTER TABLE public.geographic_match_candidate ENABLE ROW LEVEL SECURITY;
CREATE POLICY geographic_fixture_candidates ON public.geographic_match_candidate
  USING (EXISTS (SELECT 1 FROM public.geographic_match_job j WHERE j.id=job_id AND j.policy <> 'hosted-tours-candidates-v1'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.geographic_match_job j WHERE j.id=job_id AND j.policy <> 'hosted-tours-candidates-v1'));

-- These existing triggers also run under the restricted admission function.
-- Keep their lookups in the managed schema when the caller has a narrower path.
ALTER FUNCTION public.require_consumer_quote_category() SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.guard_consumer_package_writes() SET search_path = pg_catalog, public, pg_temp;

CREATE OR REPLACE FUNCTION public.enforce_geographic_match_job_policy() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  is_real_world boolean;
  place_prov text;
  place_basis text;
  place_broad boolean;
  place_status text;
  place_verified timestamptz;
  place_retired timestamptz;
BEGIN
  is_real_world := NEW.policy IN ('service-50000-wgs84-real-v1', 'package-50000-wgs84-real-v1', 'hosted-tours-candidates-v1');

  IF is_real_world AND NEW.policy <> 'hosted-tours-candidates-v1' AND right(current_database(), 5) <> '_test' THEN
    RAISE EXCEPTION 'Real-world matching policy requires an isolated test database' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.policy IS DISTINCT FROM OLD.policy OR NEW.consent_policy IS DISTINCT FROM OLD.consent_policy THEN
      RAISE EXCEPTION 'Matching job policy and consent policy are immutable' USING ERRCODE = '42501';
    END IF;
    IF is_real_world AND (
      NEW.anchor_key IS DISTINCT FROM OLD.anchor_key
      OR NEW.anchor_revision IS DISTINCT FROM OLD.anchor_revision
    ) THEN
      RAISE EXCEPTION 'Real-world matching job anchor revision is immutable' USING ERRCODE = '42501';
    END IF;
    -- A stale anchor must still allow the protected worker to close its job.
    -- Claim and finalization independently revalidate the current reference.
    IF NEW.policy = 'hosted-tours-candidates-v1' THEN RETURN NEW; END IF;
  END IF;

  IF NEW.anchor_key IS NOT NULL THEN
    SELECT provenance, accuracy_basis, is_broad_centroid, verification_status, verified_at, retired_at
      INTO place_prov, place_basis, place_broad, place_status, place_verified, place_retired
      FROM public.geographic_place
     WHERE place_key = NEW.anchor_key AND revision = NEW.anchor_revision;

    IF place_prov IS NULL THEN
      RAISE EXCEPTION 'Matching job anchor reference does not exist' USING ERRCODE = '23514';
    END IF;

    IF is_real_world THEN
      IF place_prov = 'reviewed-synthetic-fixture' THEN
        RAISE EXCEPTION 'Synthetic geographic provenance cannot qualify for real-world matching' USING ERRCODE = '23514';
      END IF;
      IF TG_OP = 'INSERT' AND (
        place_verified IS NULL
        OR place_retired IS NOT NULL
        OR place_status <> 'verified'
        OR place_broad
        OR place_basis = 'unknown'
      ) THEN
        RAISE EXCEPTION 'Real-world matching requires a verified, non-broad, active reference anchor' USING ERRCODE = '23514';
      END IF;
    ELSE
      IF place_prov <> 'reviewed-synthetic-fixture' THEN
        RAISE EXCEPTION 'Fixture matching jobs cannot bind real-world geographic anchors' USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;
CREATE OR REPLACE FUNCTION public.enforce_geographic_match_candidate_provenance() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  job_policy text;
  loc_prov text;
BEGIN
  SELECT policy INTO job_policy FROM public.geographic_match_job WHERE id = NEW.job_id;
  SELECT location_provenance INTO loc_prov FROM public.supplier_operating_location WHERE id = NEW.location_id;

  IF job_policy IS NULL OR loc_prov IS NULL THEN
    RAISE EXCEPTION 'Geographic match candidate requires valid job and location' USING ERRCODE = '23514';
  END IF;

  IF (job_policy IN ('service-50000-wgs84-real-v1', 'package-50000-wgs84-real-v1', 'hosted-tours-candidates-v1'))
     <> (loc_prov <> 'reviewed-synthetic-fixture') THEN
    RAISE EXCEPTION 'Candidate branch provenance must match the job matching policy' USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;
CREATE OR REPLACE FUNCTION public.guard_hosted_tours_downstream() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE target_revision integer;
BEGIN
  IF TG_TABLE_NAME='geographic_match_job' THEN
    IF NEW.policy = 'hosted-tours-candidates-v1' THEN RETURN NEW; END IF;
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

-- This check is called after taking the job lease lock. For admission the
-- job does not yet exist. It orders consent, anchor and pilot locks as in 046.
CREATE FUNCTION public.lock_hosted_tours_match_binding(
  target_request uuid, target_revision integer, tour_line uuid, owner_auth_generation integer,
  profile text, matching_generation integer, fingerprint text, anchor text, anchor_version integer
) RETURNS boolean
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE traveller text;
BEGIN
  SELECT q.customer_id INTO traveller FROM public.travel_request q JOIN public.consumer_package_scope s
    ON (s.request_id,s.revision)=(q.id,q.revision)
   WHERE (q.id,q.revision,q.status,s.tour_line_id)=(target_request,target_revision,'submitted',tour_line)
   FOR SHARE OF q;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM public."user" u JOIN public.user_contact c ON c.user_id=u.id
    WHERE u.id=traveller AND u.status='active' AND u."emailVerified" AND u.decision_auth_generation=owner_auth_generation
      AND c.phone_e164 IS NOT NULL AND c.phone_verified_at IS NOT NULL FOR SHARE OF u,c;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM public.travel_opportunity_consent c
    WHERE (c.request_id,c.revision,c.policy_version,c.granted_by)=(target_request,target_revision,'travel-opportunity-package-v1',traveller)
      AND (c.hosted_tours_generation,c.hosted_anchor_key,c.hosted_anchor_revision)=(matching_generation,anchor,anchor_version)
      AND c.withdrawn_at IS NULL AND c.expires_at > clock_timestamp() FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM public.geographic_place WHERE (place_key,revision)=(anchor,anchor_version) FOR SHARE;
  RETURN FOUND AND public.lock_hosted_tours_pilot_authority(profile,matching_generation,fingerprint)
    AND public.hosted_tours_geographic_evidence(target_request,target_revision,profile,matching_generation,fingerprint,anchor,anchor_version);
END
$$;
REVOKE ALL ON FUNCTION public.lock_hosted_tours_match_binding(uuid,integer,uuid,integer,text,integer,text,text,integer) FROM PUBLIC;

CREATE FUNCTION public.admit_hosted_tours_match(
  target_request uuid, target_revision integer, operator_session text,
  profile text, matching_generation integer, fingerprint text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '5s' AS $$
DECLARE actor_id text;
DECLARE platform_grant uuid;
DECLARE actor_generation integer;
DECLARE assurance_end timestamptz;
DECLARE target record;
DECLARE job_id uuid;
BEGIN
  SELECT u.id,p.grant_id,u.decision_auth_generation INTO actor_id,platform_grant,actor_generation
    FROM public."session" s JOIN public."user" u ON u.id=s."userId"
    JOIN public.platform_administrator p ON p.user_id=u.id
    WHERE s.id=operator_session AND s."expiresAt">clock_timestamp() AND u.status='active' AND u."emailVerified"
      AND NOT EXISTS (SELECT 1 FROM public.organization_membership m WHERE m.user_id=u.id AND m.status='active')
    FOR SHARE OF s,u,p;
  IF NOT FOUND OR NOT public.lock_hosted_tours_matching_grant(matching_generation,actor_id,platform_grant,actor_generation) THEN RETURN NULL; END IF;
  SELECT s.tour_line_id,q.customer_id,u.decision_auth_generation,c.hosted_anchor_key,c.hosted_anchor_revision,
     least(c.expires_at,(SELECT min(public.consumer_line_deadline(q.updated_at,r.departure_date,l.service_schedule))
       FROM public.travel_request_service l WHERE (l.request_id,l.revision)=(q.id,q.revision))) AS deadline
    INTO target
    FROM public.travel_request q JOIN public.consumer_package_scope s ON (s.request_id,s.revision)=(q.id,q.revision)
    JOIN public.travel_request_revision r ON (r.request_id,r.revision)=(q.id,q.revision)
    JOIN public.travel_opportunity_consent c ON (c.request_id,c.revision,c.policy_version)=(s.request_id,s.revision,s.consent_policy)
    JOIN public."user" u ON u.id=q.customer_id
    WHERE (q.id,q.revision,q.status)=(target_request,target_revision,'submitted') AND q.customer_id<>actor_id
    FOR SHARE OF q;
  IF NOT FOUND OR NOT public.lock_hosted_tours_match_binding(target_request,target_revision,target.tour_line_id,
    target.decision_auth_generation,profile,matching_generation,fingerprint,target.hosted_anchor_key,target.hosted_anchor_revision) THEN RETURN NULL; END IF;
  SELECT least(a.expires_at,a.verified_at+interval '5 minutes',s."expiresAt") INTO assurance_end
    FROM public.operator_assurance a JOIN public.operator_totp_credential t
      ON (t.id,t.user_id,t.grant_id)=(a.totp_credential_id,a.user_id,a.grant_id)
    JOIN public."session" s ON s.id=a.session_id
    WHERE (a.session_id,a.user_id,a.grant_id,a.auth_generation)=(operator_session,actor_id,platform_grant,actor_generation)
      AND NOT a.recovery AND a.verified_at <= clock_timestamp()
      AND a.verification_origin='https://ghumioo.com' AND t.origin=a.verification_origin AND t.revoked_at IS NULL
    FOR SHARE OF a,t;
  IF NOT FOUND OR least(assurance_end,target.deadline)<=clock_timestamp() THEN RETURN NULL; END IF;
  INSERT INTO public.geographic_match_job(request_id,request_revision,service_line_id,category_id,consent_policy,owner_generation,
    mode,policy,anchor_key,anchor_revision,deadline,hosted_generation,hosted_operator_id)
  VALUES(target_request,target_revision,target.tour_line_id,'tours-experiences','travel-opportunity-package-v1',
    target.decision_auth_generation,'shadow','hosted-tours-candidates-v1',target.hosted_anchor_key,target.hosted_anchor_revision,
    target.deadline,matching_generation,actor_id)
  ON CONFLICT(service_line_id) DO NOTHING RETURNING id INTO job_id;
  IF FOUND THEN
    INSERT INTO public.audit_event(actor_id,action,resource_type,resource_id,metadata)
    VALUES(actor_id,'geographic_match.admitted','geographic_match',job_id::text,
      jsonb_build_object('requestId',target_request,'revision',target_revision,'pilotGeneration',matching_generation));
  ELSE
    SELECT id INTO job_id FROM public.geographic_match_job WHERE service_line_id=target.tour_line_id
      AND policy='hosted-tours-candidates-v1' AND hosted_generation=matching_generation AND hosted_operator_id=actor_id;
  END IF;
  IF least(assurance_end,target.deadline)<=clock_timestamp() THEN
    RAISE EXCEPTION 'Matching admission expired' USING ERRCODE='42501';
  END IF;
  RETURN job_id;
END
$$;
REVOKE ALL ON FUNCTION public.admit_hosted_tours_match(uuid,integer,text,text,integer,text) FROM PUBLIC;

CREATE FUNCTION public.hosted_tours_match_is_current(job public.geographic_match_job, profile text, matching_generation integer, fingerprint text)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE platform_grant uuid;
DECLARE actor_generation integer;
BEGIN
  IF job.hosted_generation IS DISTINCT FROM matching_generation OR job.deadline<=clock_timestamp() THEN RETURN false; END IF;
  SELECT p.grant_id,u.decision_auth_generation INTO platform_grant,actor_generation
    FROM public.platform_administrator p JOIN public."user" u ON u.id=p.user_id
    WHERE u.id=job.hosted_operator_id AND u.status='active' AND u."emailVerified"
      AND NOT EXISTS (SELECT 1 FROM public.organization_membership m WHERE m.user_id=u.id AND m.status='active')
    FOR SHARE OF u,p;
  RETURN FOUND AND public.lock_hosted_tours_matching_grant(matching_generation,job.hosted_operator_id,platform_grant,actor_generation)
    AND public.lock_hosted_tours_match_binding(job.request_id,job.request_revision,job.service_line_id,job.owner_generation,
      profile,matching_generation,fingerprint,job.anchor_key,job.anchor_revision);
END
$$;
REVOKE ALL ON FUNCTION public.hosted_tours_match_is_current(public.geographic_match_job,text,integer,text) FROM PUBLIC;

-- Claim uses the current worker's bounded 30-second lease and queue ordering.
-- A closed binding is terminal. A wrong runtime profile cannot select another
-- generation's job or close it merely by supplying a mismatched fingerprint.
CREATE FUNCTION public.claim_hosted_tours_match(profile text, matching_generation integer, fingerprint text)
RETURNS TABLE(id uuid, request_id uuid, request_revision integer, service_line_id uuid,
  anchor_key text, anchor_revision integer, lease_token uuid, lease_until timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '5s' AS $$
DECLARE job public.geographic_match_job;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.hosted_tours_pilot_authority a
    WHERE (a.generation,a.profile_id,a.configuration_fingerprint)=(matching_generation,profile,fingerprint)) THEN RETURN; END IF;
  SELECT j.* INTO job FROM public.geographic_match_job j
    WHERE j.policy='hosted-tours-candidates-v1' AND j.hosted_generation=matching_generation AND j.status IN ('queued','matching')
      AND j.next_attempt_at<=statement_timestamp() AND (j.lease_until IS NULL OR j.lease_until<=statement_timestamp())
    ORDER BY j.deadline,j.next_attempt_at,j.id LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN; END IF;
  IF NOT public.hosted_tours_match_is_current(job,profile,matching_generation,fingerprint) THEN
    UPDATE public.geographic_match_job j SET status=CASE WHEN job.deadline<=clock_timestamp() THEN 'expired' ELSE 'suppressed' END,
      reason=CASE WHEN job.deadline<=clock_timestamp() THEN 'cutoff_expired' ELSE 'scope_closed' END,
      lease_token=NULL,lease_until=NULL WHERE j.id=job.id;
    INSERT INTO public.audit_event(action,resource_type,resource_id,metadata)
      VALUES('geographic_match.closed','geographic_match',job.id::text,jsonb_build_object('pilotGeneration',matching_generation));
    RETURN;
  END IF;
  RETURN QUERY UPDATE public.geographic_match_job j SET status='matching',lease_token=gen_random_uuid(),
     lease_until=clock_timestamp()+interval '30 seconds' WHERE j.id=job.id
     RETURNING j.id,j.request_id,j.request_revision,j.service_line_id,j.anchor_key,j.anchor_revision,j.lease_token,j.lease_until;
  INSERT INTO public.audit_event(action,resource_type,resource_id,metadata)
    VALUES('geographic_match.claimed','geographic_match',job.id::text,jsonb_build_object('pilotGeneration',matching_generation));
END
$$;
REVOKE ALL ON FUNCTION public.claim_hosted_tours_match(text,integer,text) FROM PUBLIC;

CREATE FUNCTION public.lock_hosted_tours_match_execution(job_id uuid, token uuid, profile text, matching_generation integer, fingerprint text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '5s' AS $$
DECLARE job public.geographic_match_job;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.hosted_tours_pilot_authority a
    WHERE (a.generation,a.profile_id,a.configuration_fingerprint)=(matching_generation,profile,fingerprint)) THEN RETURN false; END IF;
  SELECT j.* INTO job FROM public.geographic_match_job j
    WHERE j.id=job_id AND j.lease_token=token AND j.lease_until>clock_timestamp() AND j.status='matching'
      AND j.policy='hosted-tours-candidates-v1' AND j.hosted_generation=matching_generation FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF NOT public.hosted_tours_match_is_current(job,profile,matching_generation,fingerprint) THEN
    UPDATE public.geographic_match_job j SET status=CASE WHEN job.deadline<=clock_timestamp() THEN 'expired' ELSE 'suppressed' END,
      reason=CASE WHEN job.deadline<=clock_timestamp() THEN 'cutoff_expired' ELSE 'scope_closed' END,
      lease_token=NULL,lease_until=NULL WHERE j.id=job.id;
    INSERT INTO public.audit_event(action,resource_type,resource_id,metadata)
      VALUES('geographic_match.closed','geographic_match',job.id::text,jsonb_build_object('pilotGeneration',matching_generation));
    RETURN false;
  END IF;
  RETURN job.lease_until>clock_timestamp();
END
$$;
REVOKE ALL ON FUNCTION public.lock_hosted_tours_match_execution(uuid,uuid,text,integer,text) FROM PUBLIC;

CREATE FUNCTION public.finish_hosted_tours_match(
  job_id uuid, token uuid, profile text, matching_generation integer, fingerprint text, matches jsonb
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '5s' AS $$
DECLARE job public.geographic_match_job;
DECLARE inserted integer;
BEGIN
  IF NOT public.lock_hosted_tours_match_execution(job_id,token,profile,matching_generation,fingerprint) THEN RETURN false; END IF;
  SELECT j.* INTO job FROM public.geographic_match_job j WHERE j.id=job_id;
  IF matches IS NULL THEN
    UPDATE public.geographic_match_job j SET status='location_required',reason='service_location_unresolved',lease_token=NULL,lease_until=NULL
      WHERE j.id=job.id;
    INSERT INTO public.audit_event(action,resource_type,resource_id,metadata)
      VALUES('geographic_match.closed','geographic_match',job.id::text,jsonb_build_object('pilotGeneration',matching_generation));
    RETURN false;
  END IF;
  IF jsonb_typeof(matches) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Invalid candidate result' USING ERRCODE='23514';
  END IF;
  -- Recheck the exact review, operating scope and complete-package authority.
  -- The trusted worker holds these records while applying the shared WGS84,
  -- itinerary coverage and branch selection policies.
  INSERT INTO public.geographic_match_candidate(job_id, organization_id, location_id, anchor, distance_metres, status)
    SELECT job.id,x.organization_id,x.location_id,'service',x.distance,'shadow'
      FROM jsonb_to_recordset(matches) x(organization_id uuid,location_id uuid,branch_revision integer,distance double precision)
      JOIN public.supplier_operating_location b ON (b.id,b.organization_id,b.revision)=(x.location_id,x.organization_id,x.branch_revision)
      JOIN public.geographic_place p ON (p.place_key,p.revision)=(b.place_key,b.place_revision)
      JOIN public.organization o ON o.id=x.organization_id
     WHERE b.status='approved' AND b.approved_at IS NOT NULL AND b.revoked_at IS NULL
       AND b.latitude IS NOT NULL AND b.longitude IS NOT NULL
       AND b.coordinate_precision_metres>0 AND b.coordinate_precision_metres<=1000
       AND b.coordinate_source<>'reference_fixture' AND b.reviewed_by<>b.submitted_by AND b.reviewed_at>=b.submitted_at
       AND p.retired_at IS NULL AND p.verification_status='verified' AND p.verified_at<=b.approved_at AND p.reviewed_by IS NOT NULL
       AND p.provenance<>'reviewed-synthetic-fixture' AND p.accuracy_basis<>'unknown' AND NOT p.is_broad_centroid
       AND b.location_provenance='supplier-submitted-reviewed' AND o.type='supplier' AND o.status='active'
       AND EXISTS (SELECT 1 FROM public.supplier_operating_location_event e
         WHERE (e.location_id,e.branch_id,e.revision)=(b.id,b.branch_id,b.revision)
           AND e.action='approved' AND e.actor_role='operator' AND e.actor_id=b.reviewed_by AND e.occurred_at>=b.approved_at)
       AND NOT EXISTS (SELECT 1 FROM public.organization_membership m
         WHERE (m.organization_id,m.user_id)=(o.id,b.reviewed_by))
       AND EXISTS (SELECT 1 FROM public.supplier_profile v
         JOIN public.organization_membership m ON m.organization_id=v.organization_id
         JOIN public."user" u ON u.id=m.user_id
         WHERE v.organization_id=o.id AND v.verification_status='verified' AND v.eligibility_status='eligible'
           AND m.status='active' AND m.role IN ('owner','admin') AND u.status='active' AND u."emailVerified"
         ORDER BY m.user_id LIMIT 1 FOR SHARE OF v,m,u)
       AND EXISTS (SELECT 1 FROM public.consumer_package_provider v
         JOIN public.supplier_application a ON (a.id,a.organization_id)=(v.application_id,v.organization_id)
         JOIN public.supplier_application_event e ON (e.application_id,e.version,e.revision)=(a.id,a.version,v.application_revision)
         WHERE v.organization_id=o.id AND a.status='approved' AND v.revoked_at IS NULL AND e.action='approve'
           AND v.approved_by<>a.applicant_id AND e.actor_id<>a.applicant_id
           AND NOT EXISTS (SELECT 1 FROM public.organization_membership m
             WHERE m.organization_id=o.id AND m.user_id IN (v.approved_by,e.actor_id))
           AND NOT EXISTS (SELECT 1 FROM public.travel_request_service l
             WHERE (l.request_id,l.revision)=(job.request_id,job.request_revision)
               AND (NOT (l.category_id=ANY(v.categories)) OR NOT EXISTS (
                 SELECT 1 FROM public.supplier_operating_scope s
                  WHERE (s.location_id,s.category_id)=(b.id,l.category_id) AND s.approved_at IS NOT NULL AND s.revoked_at IS NULL
                  FOR SHARE)))
         FOR SHARE OF v,a)
     FOR SHARE OF b,p,o;
  GET DIAGNOSTICS inserted = ROW_COUNT;
  IF inserted <> jsonb_array_length(matches) THEN
    RAISE EXCEPTION 'Candidate provenance changed' USING ERRCODE='23514';
  END IF;
  UPDATE public.geographic_match_job j
    SET status=CASE WHEN inserted=0 THEN 'no_match' ELSE 'shadow_complete' END,
        reason=CASE WHEN inserted=0 THEN 'no_eligible_supplier' ELSE NULL END,
        cohort_at=statement_timestamp(),lease_token=NULL,lease_until=NULL
    WHERE j.id=job.id AND j.lease_token=token AND j.lease_until>clock_timestamp() AND j.deadline>clock_timestamp();
  IF NOT FOUND THEN RAISE EXCEPTION 'Matching lease or deadline expired' USING ERRCODE='42501'; END IF;
  INSERT INTO public.audit_event(action,resource_type,resource_id,metadata)
    VALUES('geographic_match.completed','geographic_match',job.id::text,
      jsonb_build_object('pilotGeneration',matching_generation,'candidateCount',inserted));
  RETURN true;
END
$$;
REVOKE ALL ON FUNCTION public.finish_hosted_tours_match(uuid,uuid,text,integer,text,jsonb) FROM PUBLIC;

-- Mirror the existing geographic worker failure backoff and attempt cap.
CREATE FUNCTION public.fail_hosted_tours_match(job_id uuid, token uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '5s' AS $$
  UPDATE public.geographic_match_job SET attempts=attempts+1,reason='worker_failure',
    status=CASE WHEN attempts>=4 THEN 'failed' ELSE 'queued' END,lease_token=NULL,lease_until=NULL,
    next_attempt_at=statement_timestamp()+interval '5 seconds'*(attempts+1)
   WHERE id=job_id AND lease_token=token AND lease_until>clock_timestamp() AND policy='hosted-tours-candidates-v1' AND status='matching';
$$;
REVOKE ALL ON FUNCTION public.fail_hosted_tours_match(uuid,uuid) FROM PUBLIC;

-- Down Migration
DO $$ BEGIN
  RAISE EXCEPTION 'Hosted Tours candidate matching is forward-only';
END $$;
