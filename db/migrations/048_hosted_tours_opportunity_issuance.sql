-- Up Migration
-- Bind explicit issuance to the existing package grant and exact shadow candidate.
CREATE TABLE public.hosted_tours_issuance_grant (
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
REVOKE ALL ON public.hosted_tours_issuance_grant FROM PUBLIC;

CREATE FUNCTION public.provision_hosted_tours_issuance_grant(target_generation integer, target_operator text)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp SET lock_timeout = '5s' AS $$
BEGIN
  INSERT INTO public.hosted_tours_issuance_grant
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
REVOKE ALL ON FUNCTION public.provision_hosted_tours_issuance_grant(integer,text) FROM PUBLIC;

CREATE FUNCTION public.revoke_hosted_tours_issuance_grant(target_generation integer, target_operator text)
RETURNS void LANGUAGE sql SET search_path = pg_catalog, pg_temp SET lock_timeout = '5s' AS $$
  UPDATE public.hosted_tours_issuance_grant SET revoked_at=clock_timestamp(),revoked_by=session_user
  WHERE (pilot_generation,operator_id)=(target_generation,target_operator) AND revoked_at IS NULL;
$$;
REVOKE ALL ON FUNCTION public.revoke_hosted_tours_issuance_grant(integer,text) FROM PUBLIC;

CREATE FUNCTION public.lock_hosted_tours_issuance_grant(
  target_generation integer, target_operator text, platform_grant uuid, auth_generation integer
) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '5s' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.hosted_tours_issuance_grant g
     WHERE (g.pilot_generation,g.operator_id,g.operator_grant_id,g.operator_auth_generation)
       =(target_generation,target_operator,platform_grant,auth_generation) AND g.revoked_at IS NULL
     FOR SHARE
  );
$$;
REVOKE ALL ON FUNCTION public.lock_hosted_tours_issuance_grant(integer,text,uuid,integer) FROM PUBLIC;

ALTER TABLE public.supplier_opportunity ADD COLUMN hosted_issuance_generation integer,
  ADD FOREIGN KEY (hosted_issuance_generation,created_by)
    REFERENCES public.hosted_tours_issuance_grant(pilot_generation,operator_id);
ALTER TABLE public.supplier_opportunity DROP CONSTRAINT supplier_opportunity_check3,
  DROP CONSTRAINT package_opportunity_shape;
ALTER TABLE public.supplier_opportunity ADD CONSTRAINT supplier_opportunity_issuer_binding CHECK (
  (issuer='operator' AND created_by IS NOT NULL AND match_job_id IS NULL AND operating_location_id IS NULL AND hosted_issuance_generation IS NULL)
  OR (issuer='geographic_worker' AND created_by IS NULL AND match_job_id IS NOT NULL AND operating_location_id IS NOT NULL AND hosted_issuance_generation IS NULL)
  OR (issuer='hosted_tours_operator' AND created_by IS NOT NULL AND match_job_id IS NOT NULL
    AND operating_location_id IS NOT NULL AND hosted_issuance_generation IS NOT NULL AND policy_version='travel-opportunity-package-v1')
), ADD CONSTRAINT package_opportunity_shape CHECK (
  policy_version <> 'travel-opportunity-package-v1' OR
    (issuer IN ('geographic_worker','hosted_tours_operator') AND category_id='tours-experiences'
      AND match_anchor='service' AND projection='{"kind":"package"}'::jsonb)
);

-- Existing fixture queries, writes and fallback artifacts see only their
-- previous grants. Hosted rows require the exact recipient/session operation.
ALTER TABLE public.supplier_opportunity ENABLE ROW LEVEL SECURITY;
CREATE POLICY ordinary_supplier_opportunity ON public.supplier_opportunity
  USING (issuer <> 'hosted_tours_operator') WITH CHECK (issuer <> 'hosted_tours_operator');

-- These existing trigger bodies resolve their domain tables in public when
-- called by the new function's restricted search path.
ALTER FUNCTION public.bind_request_line() SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.bind_opportunity_customer_generation() SET search_path = pg_catalog, public, pg_temp;

CREATE OR REPLACE FUNCTION public.guard_hosted_tours_downstream() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE target_revision integer;
BEGIN
  IF TG_TABLE_NAME='geographic_match_job' THEN
    IF NEW.policy='hosted-tours-candidates-v1' THEN RETURN NEW; END IF;
    target_revision := NEW.request_revision;
  ELSE
    IF NEW.issuer='hosted_tours_operator' AND current_user = pg_get_userbyid(
      (SELECT relowner FROM pg_class WHERE oid='public.supplier_opportunity'::regclass))
    THEN RETURN NEW; END IF;
    target_revision := NEW.revision;
  END IF;
  PERFORM 1 FROM public.travel_request WHERE id=NEW.request_id FOR SHARE;
  IF EXISTS (SELECT 1 FROM public.travel_opportunity_consent c
    WHERE (c.request_id,c.revision,c.policy_version)=(NEW.request_id,target_revision,'travel-opportunity-package-v1')
      AND c.hosted_tours_generation IS NOT NULL)
  THEN RAISE EXCEPTION 'Hosted Tours downstream processing is closed' USING ERRCODE='42501'; END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION public.guard_consumer_package_writes() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF TG_TABLE_NAME='supplier_quotation' THEN
    IF EXISTS (SELECT 1 FROM supplier_opportunity WHERE id=NEW.opportunity_id AND policy_version='travel-opportunity-package-v1') THEN
      RAISE EXCEPTION 'A package cannot receive a single-service quotation' USING ERRCODE='23514';
    END IF;
  ELSIF TG_TABLE_NAME='geographic_match_job' THEN
    IF NEW.consent_policy='travel-opportunity-package-v1' AND NOT EXISTS (
      SELECT 1 FROM consumer_package_scope WHERE (request_id,revision,tour_line_id)=(NEW.request_id,NEW.request_revision,NEW.service_line_id)
    ) THEN RAISE EXCEPTION 'Package job must reference the exact Tour scope' USING ERRCODE='23514'; END IF;
  ELSIF NEW.policy_version='travel-opportunity-package-v1' AND NOT EXISTS (
    SELECT 1 FROM geographic_match_job j JOIN consumer_package_scope s ON (s.request_id,s.revision)=(j.request_id,j.request_revision)
    JOIN consumer_package_provider p ON (p.organization_id,p.application_id,p.application_revision)
      =(NEW.organization_id,NEW.application_id,NEW.application_revision)
    WHERE j.id=NEW.match_job_id AND j.consent_policy=NEW.policy_version AND p.revoked_at IS NULL
      AND ((NEW.issuer='geographic_worker' AND j.mode='automatic' AND p.approved_at<=j.cohort_at)
        OR (NEW.issuer='hosted_tours_operator' AND j.policy='hosted-tours-candidates-v1' AND j.status='shadow_complete'
          AND j.hosted_generation=NEW.hosted_issuance_generation))
      AND NOT EXISTS (SELECT 1 FROM travel_request_service l WHERE (l.request_id,l.revision)=(s.request_id,s.revision)
        AND NOT (l.category_id=ANY(p.categories)))
  ) THEN RAISE EXCEPTION 'Package grant requires the exact job and complete provider approval' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION public.deny_hosted_tours_opportunity_followup() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.supplier_opportunity g WHERE g.id=NEW.opportunity_id AND g.issuer='hosted_tours_operator') THEN
    RAISE EXCEPTION 'Hosted opportunity quotations and delivery are closed' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.deny_hosted_tours_opportunity_followup() FROM PUBLIC;
CREATE TRIGGER hosted_tours_close_supplier_quote BEFORE INSERT ON public.supplier_quotation
  FOR EACH ROW EXECUTE FUNCTION public.deny_hosted_tours_opportunity_followup();
CREATE TRIGGER hosted_tours_close_package_quote BEFORE INSERT ON public.consumer_package_quotation
  FOR EACH ROW EXECUTE FUNCTION public.deny_hosted_tours_opportunity_followup();
CREATE TRIGGER hosted_tours_close_legacy_notice BEFORE INSERT ON public.marketplace_notice
  FOR EACH ROW EXECUTE FUNCTION public.deny_hosted_tours_opportunity_followup();
CREATE TRIGGER hosted_tours_close_notice_intent BEFORE INSERT ON public.supplier_notification_intent
  FOR EACH ROW EXECUTE FUNCTION public.deny_hosted_tours_opportunity_followup();

CREATE FUNCTION public.protect_hosted_tours_issuance_audit() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF current_user <> pg_get_userbyid((SELECT relowner FROM pg_class WHERE oid='public.supplier_opportunity'::regclass)) THEN
    RAISE EXCEPTION 'Hosted issuance audit requires the protected operation' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.protect_hosted_tours_issuance_audit() FROM PUBLIC;
CREATE TRIGGER protect_hosted_tours_issuance_audit BEFORE INSERT ON public.audit_event
  FOR EACH ROW WHEN (NEW.action='supplier_opportunity.hosted_tours_issued')
  EXECUTE FUNCTION public.protect_hosted_tours_issuance_audit();

CREATE FUNCTION public.hosted_tours_issuance_actor(operator_session text, generation integer)
RETURNS text LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
  SELECT u.id
  FROM public."session" s JOIN public."user" u ON u.id=s."userId"
  JOIN public.platform_administrator p ON p.user_id=u.id
  JOIN public.operator_assurance a ON (a.session_id,a.user_id,a.grant_id,a.auth_generation)=(s.id,u.id,p.grant_id,u.decision_auth_generation)
  JOIN public.operator_totp_credential t ON (t.id,t.user_id,t.grant_id)=(a.totp_credential_id,u.id,p.grant_id)
  JOIN public.hosted_tours_issuance_grant g ON (g.pilot_generation,g.operator_id,g.operator_grant_id,g.operator_auth_generation)
    =(generation,u.id,p.grant_id,u.decision_auth_generation)
  WHERE s.id=operator_session AND least(s."expiresAt",a.expires_at,a.verified_at+interval '5 minutes') > clock_timestamp()
    AND u.status='active' AND u."emailVerified" AND g.revoked_at IS NULL AND t.revoked_at IS NULL
    AND NOT a.recovery AND a.verified_at<=clock_timestamp() AND a.verification_origin='https://ghumioo.com' AND t.origin=a.verification_origin
    AND NOT EXISTS (SELECT 1 FROM public.organization_membership m WHERE m.user_id=u.id AND m.status='active')
  FOR SHARE OF s,u,p,g,a,t
$$;
REVOKE ALL ON FUNCTION public.hosted_tours_issuance_actor(text,integer) FROM PUBLIC;

-- Internal only. Match the worker's organization -> job -> request order
-- before reading branch and provider evidence.
CREATE FUNCTION public.lock_hosted_tours_opportunity_candidate(
  target_job uuid, target_org uuid, target_location uuid, profile text, target_generation integer, fingerprint text
) RETURNS TABLE(request_id uuid, request_revision integer, owner_id text, tour_line_id uuid,
  anchor_key text, anchor_revision integer, branch_revision integer, distance double precision,
  application_id uuid, application_revision integer, expires_at timestamptz)
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE job public.geographic_match_job;
DECLARE locked_organization uuid;
BEGIN
  SELECT o.id INTO locked_organization FROM public.organization o
    WHERE o.id=target_org AND o.type='supplier' AND o.status='active' FOR SHARE;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT j.* INTO job FROM public.geographic_match_job j
    WHERE j.id=target_job AND j.policy='hosted-tours-candidates-v1' AND j.status='shadow_complete'
      AND j.lease_token IS NULL AND j.cohort_at IS NOT NULL AND j.hosted_generation=target_generation
    FOR SHARE;
  IF NOT FOUND OR NOT public.hosted_tours_match_is_current(job,profile,target_generation,fingerprint) THEN RETURN; END IF;
  RETURN QUERY SELECT q.id,q.revision,q.customer_id,job.service_line_id,job.anchor_key,job.anchor_revision,b.revision,
    c.distance_metres,v.application_id,v.application_revision,least(consent.expires_at,job.deadline)
  FROM public.geographic_match_candidate c
  JOIN public.supplier_operating_location b ON (b.id,b.organization_id)=(c.location_id,c.organization_id)
  JOIN public.geographic_place p ON (p.place_key,p.revision)=(b.place_key,b.place_revision)
  JOIN public.supplier_profile sp ON sp.organization_id=b.organization_id
  JOIN public.consumer_package_provider v ON v.organization_id=b.organization_id
  JOIN public.supplier_application a ON (a.id,a.organization_id)=(v.application_id,v.organization_id)
  JOIN public.supplier_application_event e ON (e.application_id,e.version,e.revision)=(a.id,a.version,v.application_revision)
  JOIN public.travel_request q ON q.id=job.request_id
  JOIN public.travel_opportunity_consent consent ON (consent.request_id,consent.revision,consent.policy_version)
    =(q.id,q.revision,job.consent_policy)
  WHERE (c.job_id,c.organization_id,c.location_id,c.anchor,c.status)=(job.id,target_org,target_location,'service','shadow')
    AND sp.verification_status='verified' AND sp.eligibility_status='eligible'
    AND a.status='approved' AND v.revoked_at IS NULL AND v.approved_at<=job.cohort_at AND e.action='approve'
    AND v.approved_by<>a.applicant_id AND e.actor_id<>a.applicant_id
    AND NOT EXISTS (SELECT 1 FROM public.organization_membership m
      WHERE m.organization_id=target_org AND m.user_id IN (v.approved_by,e.actor_id,b.reviewed_by))
    AND b.status='approved' AND b.revoked_at IS NULL AND b.approved_at<=job.cohort_at
    AND b.location_provenance='supplier-submitted-reviewed' AND b.coordinate_source<>'reference_fixture'
    AND b.latitude IS NOT NULL AND b.longitude IS NOT NULL AND b.coordinate_precision_metres>0 AND b.coordinate_precision_metres<=1000
    AND b.reviewed_by<>b.submitted_by AND b.reviewed_at>=b.submitted_at
    AND p.retired_at IS NULL AND p.verification_status='verified' AND NOT p.is_broad_centroid
    AND p.verified_at<=b.approved_at AND p.reviewed_by IS NOT NULL AND p.accuracy_basis<>'unknown'
    AND p.provenance<>'reviewed-synthetic-fixture'
    AND EXISTS (SELECT 1 FROM public.supplier_operating_location_event review
      WHERE (review.location_id,review.branch_id,review.revision)=(b.id,b.branch_id,b.revision)
        AND review.action='approved' AND review.actor_role='operator' AND review.actor_id=b.reviewed_by
        AND review.occurred_at>=b.approved_at)
    AND NOT EXISTS (SELECT 1 FROM public.travel_request_service l
      WHERE (l.request_id,l.revision)=(q.id,q.revision) AND (NOT (l.category_id=ANY(v.categories))
        OR NOT EXISTS (SELECT 1 FROM public.supplier_operating_scope t
          WHERE (t.location_id,t.category_id)=(b.id,l.category_id) AND t.approved_at IS NOT NULL AND t.revoked_at IS NULL FOR SHARE)))
    AND EXISTS (SELECT 1 FROM public.organization_membership m
      JOIN public."user" u ON u.id=m.user_id JOIN public.user_contact uc ON uc.user_id=u.id
      WHERE m.organization_id=target_org AND m.status='active' AND m.role IN ('owner','admin')
        AND u.status='active' AND u."emailVerified" AND uc.phone_e164 IS NOT NULL AND uc.phone_verified_at IS NOT NULL
      ORDER BY m.user_id LIMIT 1 FOR SHARE OF m,u,uc)
  FOR SHARE OF c,b,p,sp,v,a;
END
$$;
REVOKE ALL ON FUNCTION public.lock_hosted_tours_opportunity_candidate(uuid,uuid,uuid,text,integer,text) FROM PUBLIC;

CREATE FUNCTION public.inspect_hosted_tours_issuance(
  target_job uuid, target_org uuid, target_location uuid, operator_session text, profile text, generation integer, fingerprint text
) RETURNS TABLE(request_id uuid, request_revision integer, owner_id text, tour_line_id uuid,
  anchor_key text, anchor_revision integer, branch_revision integer, distance double precision,
  application_id uuid, application_revision integer, expires_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '5s' AS $$
DECLARE operator_id text;
BEGIN
  operator_id := public.hosted_tours_issuance_actor(operator_session,generation);
  IF operator_id IS NULL THEN RETURN; END IF;
  RETURN QUERY SELECT c.* FROM public.lock_hosted_tours_opportunity_candidate(target_job,target_org,target_location,profile,generation,fingerprint) c
    WHERE c.owner_id<>operator_id;
END
$$;
REVOKE ALL ON FUNCTION public.inspect_hosted_tours_issuance(uuid,uuid,uuid,text,text,integer,text) FROM PUBLIC;

CREATE FUNCTION public.issue_hosted_tours_opportunity(
  target_request uuid, target_revision integer, target_job uuid, target_org uuid, target_location uuid,
  target_application uuid, target_application_revision integer, operator_session text, profile text, generation integer, fingerprint text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '5s' AS $$
DECLARE issuing_operator text;
DECLARE target record;
DECLARE issued_id uuid;
BEGIN
  issuing_operator := public.hosted_tours_issuance_actor(operator_session,generation);
  IF issuing_operator IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO target FROM public.lock_hosted_tours_opportunity_candidate(target_job,target_org,target_location,profile,generation,fingerprint);
  IF NOT FOUND OR target.owner_id=issuing_operator OR target.expires_at<=clock_timestamp()
    OR (target.request_id,target.request_revision,target.application_id,target.application_revision)
      IS DISTINCT FROM (target_request,target_revision,target_application,target_application_revision)
  THEN RETURN NULL; END IF;

  INSERT INTO public.supplier_opportunity(organization_id,request_id,revision,category_id,application_id,application_revision,
    policy_version,projection,created_by,issuer,match_job_id,operating_location_id,match_anchor,hosted_issuance_generation,created_at,expires_at)
  VALUES(target_org,target_request,target_revision,'tours-experiences',target_application,target_application_revision,
    'travel-opportunity-package-v1','{"kind":"package"}',issuing_operator,'hosted_tours_operator',
    target_job,target_location,'service',generation,statement_timestamp(),
    least(target.expires_at,statement_timestamp()+interval '7 days'))
  ON CONFLICT (organization_id,service_line_id) DO NOTHING RETURNING id INTO issued_id;
  IF FOUND THEN
    INSERT INTO public.audit_event(actor_id,action,resource_type,resource_id,organization_id,metadata)
    VALUES(issuing_operator,'supplier_opportunity.hosted_tours_issued','supplier_opportunity',issued_id::text,target_org,
      jsonb_build_object('revision',target_revision,'pilotGeneration',generation,'jobId',target_job));
  ELSE
    SELECT g.id INTO issued_id FROM public.supplier_opportunity g
    JOIN public.supplier_profile p ON p.organization_id=g.organization_id
    WHERE (g.organization_id,g.request_id,g.revision,g.category_id)=(target_org,target_request,target_revision,'tours-experiences')
      AND (g.issuer,g.created_by,g.match_job_id,g.operating_location_id,g.hosted_issuance_generation)
        =('hosted_tours_operator',issuing_operator,target_job,target_location,generation)
      AND (g.application_id,g.application_revision)=(target_application,target_application_revision)
      AND g.revoked_at IS NULL AND g.expires_at>clock_timestamp() AND p.updated_at<=g.created_at
    FOR SHARE OF g;
  END IF;
  IF target.expires_at<=clock_timestamp() OR public.hosted_tours_issuance_actor(operator_session,generation) IS DISTINCT FROM issuing_operator
  THEN RAISE EXCEPTION 'Hosted opportunity issuance expired' USING ERRCODE='42501'; END IF;
  RETURN issued_id;
END
$$;
REVOKE ALL ON FUNCTION public.issue_hosted_tours_opportunity(uuid,integer,uuid,uuid,uuid,uuid,integer,text,text,integer,text) FROM PUBLIC;

CREATE FUNCTION public.read_hosted_tours_opportunities(
  target_org uuid, target_opportunity uuid, recipient_session text, profile text, generation integer, fingerprint text
) RETURNS TABLE(opportunity_id uuid, location_id uuid, request_id uuid, request_revision integer, owner_id text, tour_line_id uuid,
  anchor_key text, anchor_revision integer, branch_revision integer, distance double precision,
  application_id uuid, application_revision integer, expires_at timestamptz, shared_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '5s' AS $$
DECLARE issued record;
BEGIN
  PERFORM 1 FROM public.organization o WHERE o.id=target_org AND o.type='supplier' AND o.status='active' FOR SHARE;
  IF NOT FOUND THEN RETURN; END IF;
  PERFORM 1 FROM public."session" s JOIN public."user" u ON u.id=s."userId"
    JOIN public.user_contact c ON c.user_id=u.id
    JOIN public.organization_membership m ON (m.organization_id,m.user_id)=(target_org,u.id)
   WHERE s.id=recipient_session AND s."expiresAt">clock_timestamp() AND u.status='active' AND u."emailVerified"
     AND c.phone_e164 IS NOT NULL AND c.phone_verified_at IS NOT NULL
     AND m.status='active' AND m.role IN ('owner','admin')
   FOR SHARE OF s,u,c,m;
  IF NOT FOUND THEN RETURN; END IF;

  FOR issued IN SELECT g.* FROM public.supplier_opportunity g
    WHERE g.organization_id=target_org AND (target_opportunity IS NULL OR g.id=target_opportunity)
      AND g.issuer='hosted_tours_operator' AND g.hosted_issuance_generation=generation
      AND g.revoked_at IS NULL AND g.expires_at>clock_timestamp()
    ORDER BY g.request_id,g.id
  LOOP
    PERFORM 1 FROM public."user" u JOIN public.platform_administrator p ON p.user_id=u.id
      WHERE u.id=issued.created_by AND u.status='active' AND u."emailVerified"
        AND public.lock_hosted_tours_issuance_grant(generation,u.id,p.grant_id,u.decision_auth_generation)
        AND NOT EXISTS (SELECT 1 FROM public.organization_membership m WHERE m.user_id=u.id AND m.status='active')
      FOR SHARE OF u,p;
    IF NOT FOUND THEN CONTINUE; END IF;

    RETURN QUERY SELECT g.id,g.operating_location_id,k.request_id,k.request_revision,k.owner_id,k.tour_line_id,
      k.anchor_key,k.anchor_revision,k.branch_revision,k.distance,k.application_id,k.application_revision,
      least(g.expires_at,k.expires_at),g.created_at
      FROM public.lock_hosted_tours_opportunity_candidate(issued.match_job_id,target_org,issued.operating_location_id,profile,generation,fingerprint) k
      JOIN public.supplier_opportunity g ON g.id=issued.id
      JOIN public.supplier_profile p ON p.organization_id=g.organization_id
     WHERE (g.request_id,g.revision,g.application_id,g.application_revision)=(k.request_id,k.request_revision,k.application_id,k.application_revision)
       AND g.revoked_at IS NULL AND least(g.expires_at,k.expires_at)>clock_timestamp() AND p.updated_at<=g.created_at
     FOR SHARE OF g,p;
  END LOOP;
END
$$;
REVOKE ALL ON FUNCTION public.read_hosted_tours_opportunities(uuid,uuid,text,text,integer,text) FROM PUBLIC;

-- Down Migration
DO $$ BEGIN
  RAISE EXCEPTION 'Hosted Tours opportunity issuance is forward-only';
END $$;
