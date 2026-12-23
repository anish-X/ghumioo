-- Up Migration
-- L5.11 opportunities remain hidden from ordinary runtime queries. The same
-- fence applies to their drafts, versions and withdrawals on the fallback app.
ALTER TABLE public.consumer_package_quotation ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consumer_package_quotation_version
  ADD COLUMN submission_phone_generation integer CHECK (submission_phone_generation>=0);
ALTER TABLE public.consumer_package_quotation_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consumer_package_quotation_withdrawal ENABLE ROW LEVEL SECURITY;
CREATE POLICY ordinary_package_header ON public.consumer_package_quotation
  USING (EXISTS (SELECT 1 FROM public.supplier_opportunity g WHERE g.id=opportunity_id));
CREATE POLICY ordinary_package_version ON public.consumer_package_quotation_version
  USING (EXISTS (SELECT 1 FROM public.consumer_package_quotation h WHERE h.opportunity_id=consumer_package_quotation_version.opportunity_id));
CREATE POLICY ordinary_package_withdrawal ON public.consumer_package_quotation_withdrawal
  USING (EXISTS (SELECT 1 FROM public.consumer_package_quotation h WHERE h.opportunity_id=consumer_package_quotation_withdrawal.opportunity_id));

-- Only the package header moves to the new scoped path. The other migration
-- 048 fences still reject hosted single-service offers and notification work.
DROP TRIGGER hosted_tours_close_package_quote ON public.consumer_package_quotation;

CREATE OR REPLACE FUNCTION public.guard_consumer_package_quotation_header() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Package quotation headers are retained' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM public.supplier_opportunity g WHERE g.id=NEW.opportunity_id AND g.issuer='hosted_tours_operator') THEN
    IF current_user <> pg_get_userbyid((SELECT relowner FROM pg_class WHERE oid='public.consumer_package_quotation'::regclass)) THEN
      RAISE EXCEPTION 'Hosted quotations require the scoped command' USING ERRCODE='42501';
    END IF;
  ELSIF right(current_database(),5) <> '_test' THEN
    RAISE EXCEPTION 'Package quotations require an isolated test database' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'UPDATE' AND (
    (NEW.opportunity_id,NEW.organization_id,NEW.request_id,NEW.request_revision,NEW.public_reference,NEW.created_by)
      IS DISTINCT FROM (OLD.opportunity_id,OLD.organization_id,OLD.request_id,OLD.request_revision,OLD.public_reference,OLD.created_by)
    OR NEW.edit_version <> OLD.edit_version + 1
  ) THEN
    RAISE EXCEPTION 'Package quotation identity and edit sequence are immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
REVOKE EXECUTE ON FUNCTION guard_consumer_package_quotation_header() FROM PUBLIC;


CREATE OR REPLACE FUNCTION public.guard_consumer_package_quotation_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE header consumer_package_quotation;
DECLARE next_version integer;
DECLARE members integer;
DECLARE deadline timestamptz;
DECLARE allocation_total numeric;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Package quotation versions and withdrawals are append-only' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM public.supplier_opportunity g WHERE g.id=NEW.opportunity_id AND g.issuer='hosted_tours_operator') THEN
    IF current_user <> pg_get_userbyid((SELECT relowner FROM pg_class WHERE oid='public.consumer_package_quotation'::regclass)) THEN
      RAISE EXCEPTION 'Hosted quotations require the scoped command' USING ERRCODE='42501';
    END IF;
  ELSIF right(current_database(),5) <> '_test' THEN
    RAISE EXCEPTION 'Package quotations require an isolated test database' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO STRICT header FROM consumer_package_quotation WHERE opportunity_id = NEW.opportunity_id FOR UPDATE;
  SELECT coalesce(max(version),0) + 1 INTO next_version FROM consumer_package_quotation_version WHERE opportunity_id = NEW.opportunity_id;
  IF TG_TABLE_NAME = 'consumer_package_quotation_withdrawal' THEN
    NEW.withdrawn_at := clock_timestamp();
    IF NEW.version <> next_version - 1 OR NOT EXISTS (
      SELECT 1 FROM consumer_package_quotation_version v WHERE (v.opportunity_id,v.version) = (NEW.opportunity_id,NEW.version)
        AND v.valid_until > NEW.withdrawn_at
    ) THEN
      RAISE EXCEPTION 'Only the current unexpired version can be withdrawn' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  SELECT count(*) INTO members FROM travel_request_service WHERE (request_id,revision) = (header.request_id,header.request_revision);
  IF jsonb_typeof(NEW.availability) IS DISTINCT FROM 'object'
    OR (SELECT count(*) FROM jsonb_object_keys(NEW.availability)) <> members
    OR EXISTS (SELECT 1 FROM travel_request_service l JOIN travel_request_revision r USING(request_id,revision)
      WHERE (l.request_id,l.revision) = (header.request_id,header.request_revision) AND (
        coalesce(NEW.availability->>l.line_id::text,'') NOT IN ('confirmed','conditional')
        OR (NEW.availability->>l.line_id::text = 'confirmed'
          AND coalesce(l.service_schedule #>> '{dates,mode}',r.date_mode) <> 'exact')
      ))
  THEN
    RAISE EXCEPTION 'Availability must cover every exact package service' USING ERRCODE = '23514';
  END IF;

  IF NEW.allocations IS NOT NULL THEN
    IF jsonb_typeof(NEW.allocations) <> 'object'
      OR (SELECT count(*) FROM jsonb_object_keys(NEW.allocations)) <> members
      OR EXISTS (SELECT 1 FROM travel_request_service l WHERE (l.request_id,l.revision) = (header.request_id,header.request_revision)
        AND NOT (NEW.allocations ? l.line_id::text))
      OR EXISTS (SELECT 1 FROM jsonb_each(NEW.allocations) a
        WHERE jsonb_typeof(a.value) <> 'number' OR a.value::text !~ '^(0|[1-9][0-9]{0,11})$')
    THEN
      RAISE EXCEPTION 'Allocations require one integer amount for each exact package service' USING ERRCODE = '23514';
    END IF;
    SELECT sum(a.value::text::numeric) INTO allocation_total FROM jsonb_each(NEW.allocations) a;
    IF allocation_total IS DISTINCT FROM NEW.total_minor::numeric THEN
      RAISE EXCEPTION 'Allocations must reconcile to the package total' USING ERRCODE = '23514';
    END IF;
  END IF;

  SELECT least(g.expires_at,c.expires_at,j.deadline,min(consumer_line_deadline(q.updated_at,r.departure_date,l.service_schedule)))
    INTO deadline
    FROM supplier_opportunity g JOIN travel_request q ON (q.id,q.revision) = (g.request_id,g.revision)
    JOIN "user" owner_account ON owner_account.id = q.customer_id
    JOIN travel_opportunity_consent c ON (c.request_id,c.revision,c.policy_version) = (g.request_id,g.revision,g.policy_version)
    JOIN geographic_match_job j ON j.id = g.match_job_id
    JOIN travel_request_revision r ON (r.request_id,r.revision) = (q.id,q.revision)
    JOIN travel_request_service l ON (l.request_id,l.revision) = (q.id,q.revision)
    JOIN organization o ON o.id = g.organization_id
    JOIN consumer_package_provider p ON (p.organization_id,p.application_id,p.application_revision) =
      (g.organization_id,g.application_id,g.application_revision)
    JOIN organization_membership m ON (m.organization_id,m.user_id) = (g.organization_id,NEW.submitted_by)
    JOIN "user" u ON u.id = m.user_id
    WHERE g.id = NEW.opportunity_id AND q.status = 'submitted' AND g.revoked_at IS NULL AND c.withdrawn_at IS NULL
      AND c.granted_by = q.customer_id AND owner_account.status = 'active' AND owner_account."emailVerified"
      AND owner_account.decision_auth_generation = g.customer_auth_generation
      AND p.revoked_at IS NULL AND o.status = 'active' AND m.status = 'active' AND m.role IN ('owner','admin')
      AND u.status = 'active' AND u."emailVerified"
      AND (u.decision_auth_generation,m.decision_auth_generation) =
        (NEW.submission_auth_generation,NEW.submission_membership_generation)
    GROUP BY g.expires_at,c.expires_at,j.deadline;
  NEW.published_at := clock_timestamp();
  IF next_version <> NEW.version OR NEW.source_edit_version <> header.edit_version
    OR NEW.valid_until IS DISTINCT FROM header.review_expires_at
    OR header.review IS DISTINCT FROM jsonb_build_object(
      'currency',NEW.currency,'totalMinor',NEW.total_minor,'availability',NEW.availability,'allocations',NEW.allocations)
    OR deadline IS NULL OR NEW.valid_until > deadline OR NEW.valid_until <= NEW.published_at
    OR NEW.valid_until > NEW.published_at + interval '72 hours'
  THEN
    RAISE EXCEPTION 'Package quotation requires a current reviewed scope and deadline' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
REVOKE EXECUTE ON FUNCTION guard_consumer_package_quotation_version() FROM PUBLIC;

-- Capabilities can be independently provisioned once, and independently
-- revoked. A runtime flag cannot recreate a revoked database authorization.
CREATE TABLE public.hosted_tours_quotation_capability (
  generation integer NOT NULL REFERENCES public.hosted_tours_pilot_authority(generation),
  capability text NOT NULL CHECK (capability IN ('authoring','publication')),
  provisioned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  provisioned_by name NOT NULL DEFAULT session_user,
  revoked_at timestamptz,
  PRIMARY KEY (generation,capability)
);
REVOKE ALL ON public.hosted_tours_quotation_capability FROM PUBLIC;

CREATE FUNCTION public.lock_hosted_tours_quote_capability(
  target_generation integer, target_capability text
) RETURNS boolean LANGUAGE sql SET search_path=pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.hosted_tours_quotation_capability c
    WHERE (c.generation,c.capability)=(target_generation,target_capability) AND c.revoked_at IS NULL
    FOR SHARE
  )
$$;
REVOKE ALL ON FUNCTION public.lock_hosted_tours_quote_capability(integer,text) FROM PUBLIC;

CREATE TABLE public.hosted_tours_quote_exception_grant (
  generation integer NOT NULL REFERENCES public.hosted_tours_pilot_authority(generation),
  operator_id text NOT NULL REFERENCES public."user"(id),
  grant_id uuid NOT NULL,
  auth_generation integer NOT NULL CHECK (auth_generation>=0),
  provisioned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  provisioned_by name NOT NULL DEFAULT session_user,
  revoked_at timestamptz,
  PRIMARY KEY (generation,operator_id)
);
REVOKE ALL ON public.hosted_tours_quote_exception_grant FROM PUBLIC;

-- Package versions already hold only structured terms. Record their approved
-- anonymous snapshot and decision here, keyed to the immutable package version
-- instead of forging a single-service source for the old publication tables.
CREATE TABLE public.consumer_package_publication_event (
  opportunity_id uuid NOT NULL,
  version integer NOT NULL,
  sequence integer NOT NULL CHECK (sequence IN (1,2)),
  state text NOT NULL CHECK (state IN ('published','held','released','rejected')),
  reason text CHECK (reason IN ('policy_concern','category_unavailable')),
  projection jsonb CHECK (jsonb_typeof(projection)='object' AND octet_length(projection::text)<=2048),
  reviewer_id text,
  generation integer NOT NULL REFERENCES public.hosted_tours_pilot_authority(generation),
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (opportunity_id,version,sequence),
  FOREIGN KEY (opportunity_id,version) REFERENCES public.consumer_package_quotation_version(opportunity_id,version),
  FOREIGN KEY (generation,reviewer_id) REFERENCES public.hosted_tours_quote_exception_grant(generation,operator_id),
  CHECK ((state IN ('published','released'))=(projection IS NOT NULL) AND (state IN ('held','rejected'))=(reason IS NOT NULL)),
  CHECK ((sequence=1 AND reviewer_id IS NULL AND state IN ('published','held')) OR
    (sequence=2 AND reviewer_id IS NOT NULL AND state IN ('released','rejected')))
);
REVOKE ALL ON public.consumer_package_publication_event FROM PUBLIC;

CREATE FUNCTION public.retain_package_publication_event() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'Package publication events are append-only' USING ERRCODE='23514';
END
$$;
REVOKE ALL ON FUNCTION public.retain_package_publication_event() FROM PUBLIC;
CREATE TRIGGER retain_package_publication_event BEFORE UPDATE OR DELETE ON public.consumer_package_publication_event
  FOR EACH ROW EXECUTE FUNCTION public.retain_package_publication_event();

CREATE FUNCTION public.hosted_tours_quote_actor(target_org uuid, acting_session text)
RETURNS TABLE (user_id text, account_generation integer, membership_generation integer, phone_generation integer)
LANGUAGE sql SET search_path=pg_catalog, pg_temp AS $$
  SELECT u.id,u.decision_auth_generation,m.decision_auth_generation,c.phone_verification_generation
  FROM public."session" s JOIN public."user" u ON u.id=s."userId"
  JOIN public.user_contact c ON c.user_id=u.id
  JOIN public.organization_membership m ON (m.organization_id,m.user_id)=(target_org,u.id)
  WHERE s.id=acting_session AND s."expiresAt">clock_timestamp() AND u.status='active' AND u."emailVerified"
    AND c.phone_e164 IS NOT NULL AND c.phone_verified_at IS NOT NULL
    AND m.status='active' AND m.role IN ('owner','admin')
  FOR SHARE OF s,u,c,m
$$;
REVOKE ALL ON FUNCTION public.hosted_tours_quote_actor(uuid,text) FROM PUBLIC;

-- This is the actor-independent part of the migration 048 recipient check.
-- Callers establish their distinct supplier, owner or operator authority.
CREATE FUNCTION public.lock_hosted_tours_quote_opportunity(
  target uuid, target_org uuid, profile text, generation integer, fingerprint text
) RETURNS TABLE (opportunity_id uuid, location_id uuid, request_id uuid, request_revision integer, owner_id text, tour_line_id uuid,
  anchor_key text, anchor_revision integer, branch_revision integer, distance double precision,
  application_id uuid, application_revision integer, expires_at timestamptz, shared_at timestamptz)
LANGUAGE plpgsql SET search_path=pg_catalog, pg_temp AS $$
DECLARE issued public.supplier_opportunity;
BEGIN
  PERFORM 1 FROM public.organization o WHERE o.id=target_org AND o.type='supplier' AND o.status='active' FOR SHARE;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT g.* INTO issued FROM public.supplier_opportunity g
    WHERE (g.id,g.organization_id,g.issuer,g.hosted_issuance_generation)=(target,target_org,'hosted_tours_operator',generation)
      AND g.revoked_at IS NULL AND g.expires_at>clock_timestamp();
  IF NOT FOUND THEN RETURN; END IF;
  PERFORM 1 FROM public."user" u JOIN public.platform_administrator p ON p.user_id=u.id
    WHERE u.id=issued.created_by AND u.status='active' AND u."emailVerified"
      AND public.lock_hosted_tours_issuance_grant(generation,u.id,p.grant_id,u.decision_auth_generation)
      AND NOT EXISTS (SELECT 1 FROM public.organization_membership m WHERE m.user_id=u.id AND m.status='active')
    FOR SHARE OF u,p;
  IF NOT FOUND THEN RETURN; END IF;
  IF NOT public.lock_hosted_tours_quote_capability(generation,'authoring') THEN RETURN; END IF;

  RETURN QUERY
    SELECT g.id,g.operating_location_id,k.request_id,k.request_revision,k.owner_id,k.tour_line_id,
      k.anchor_key,k.anchor_revision,k.branch_revision,k.distance,k.application_id,k.application_revision,
      least(g.expires_at,k.expires_at),g.created_at
    FROM public.lock_hosted_tours_opportunity_candidate(issued.match_job_id,target_org,issued.operating_location_id,profile,generation,fingerprint) k
    JOIN public.supplier_opportunity g ON g.id=issued.id
    JOIN public.supplier_profile p ON p.organization_id=g.organization_id
    WHERE (g.request_id,g.revision,g.application_id,g.application_revision)=(k.request_id,k.request_revision,k.application_id,k.application_revision)
      AND g.revoked_at IS NULL AND least(g.expires_at,k.expires_at)>clock_timestamp() AND p.updated_at<=g.created_at
    FOR SHARE OF g,p;
END
$$;
REVOKE ALL ON FUNCTION public.lock_hosted_tours_quote_opportunity(uuid,uuid,text,integer,text) FROM PUBLIC;

CREATE FUNCTION public.hosted_tours_package_minor(value text)
RETURNS bigint LANGUAGE sql IMMUTABLE SET search_path=pg_catalog, pg_temp AS $$
  SELECT CASE WHEN value ~ '^[0-9]{1,10}(\.[0-9]{1,2})?$' THEN (value::numeric*100)::bigint END
$$;
REVOKE ALL ON FUNCTION public.hosted_tours_package_minor(text) FROM PUBLIC;

-- The server's package review provides field-specific messages. The write
-- boundary independently derives the same canonical terms from the locked draft.
CREATE FUNCTION public.hosted_tours_package_terms(
  target_request uuid, target_revision integer, draft jsonb, needs_review boolean
) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog, pg_temp AS $$
DECLARE members integer;
DECLARE price bigint;
DECLARE availability jsonb;
DECLARE allocations jsonb;
BEGIN
  IF jsonb_typeof(draft) IS DISTINCT FROM 'object'
    OR (SELECT array_agg(key ORDER BY key) FROM jsonb_object_keys(draft) key)
      IS DISTINCT FROM ARRAY['currency','priceMode','services','total','validityHours']
    OR draft->>'currency' NOT IN ('NPR')
    OR draft->>'priceMode' NOT IN ('total','itemized')
    OR draft->>'validityHours' NOT IN ('24','48','72')
    OR jsonb_typeof(draft->'total') IS DISTINCT FROM 'string' OR length(draft->>'total')>16
    OR jsonb_typeof(draft->'services') IS DISTINCT FROM 'array'
    OR EXISTS (SELECT 1 FROM jsonb_each(draft) item WHERE item.key<>'services' AND jsonb_typeof(item.value)<>'string')
  THEN RETURN NULL; END IF;

  SELECT count(*) INTO members FROM public.travel_request_service l
    WHERE (l.request_id,l.revision)=(target_request,target_revision);
  IF members NOT BETWEEN 1 AND 4 OR jsonb_array_length(draft->'services')<>members OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(draft->'services') item WHERE jsonb_typeof(item)<>'object'
  ) THEN RETURN NULL; END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(draft->'services') item
    WHERE (SELECT array_agg(key ORDER BY key) FROM jsonb_object_keys(item) key) IS DISTINCT FROM ARRAY['allocation','availability','lineId']
      OR EXISTS (SELECT 1 FROM jsonb_each(item) f WHERE jsonb_typeof(f.value)<>'string')
      OR item->>'availability' NOT IN ('','confirmed','conditional') OR length(item->>'allocation')>16
  ) OR (
    SELECT count(*) FROM public.travel_request_service l
    WHERE (l.request_id,l.revision)=(target_request,target_revision)
      AND EXISTS (SELECT 1 FROM jsonb_array_elements(draft->'services') item WHERE item->>'lineId'=l.line_id::text)
  )<>members THEN RETURN NULL; END IF;
  IF NOT needs_review THEN RETURN '{}'::jsonb; END IF;

  price := public.hosted_tours_package_minor(draft->>'total');
  IF price IS NULL OR price NOT BETWEEN 1 AND 100000000000 OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(draft->'services') item WHERE item->>'availability'=''
  ) THEN RETURN NULL; END IF;
  SELECT jsonb_object_agg(item->>'lineId',item->>'availability') INTO availability
    FROM jsonb_array_elements(draft->'services') item;
  IF EXISTS (
    SELECT 1 FROM public.travel_request_service l JOIN public.travel_request_revision r USING(request_id,revision)
    WHERE (l.request_id,l.revision)=(target_request,target_revision) AND availability->>l.line_id::text='confirmed'
      AND coalesce(l.service_schedule#>>'{dates,mode}',r.date_mode)<>'exact'
  ) THEN RETURN NULL; END IF;
  IF draft->>'priceMode'='itemized' THEN
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(draft->'services') item
      WHERE public.hosted_tours_package_minor(item->>'allocation') IS NULL
        OR public.hosted_tours_package_minor(item->>'allocation')>100000000000
    ) OR (
      SELECT sum(public.hosted_tours_package_minor(item->>'allocation')) FROM jsonb_array_elements(draft->'services') item
    )<>price THEN RETURN NULL; END IF;
    SELECT jsonb_object_agg(item->>'lineId',public.hosted_tours_package_minor(item->>'allocation')) INTO allocations
      FROM jsonb_array_elements(draft->'services') item;
  END IF;
  RETURN jsonb_build_object('currency','NPR','totalMinor',price,'availability',availability,'allocations',allocations);
END
$$;
REVOKE ALL ON FUNCTION public.hosted_tours_package_terms(uuid,integer,jsonb,boolean) FROM PUBLIC;

-- Reuse the current package service projection (category, availability,
-- optional allocation). Neither service keys nor source actor fields are public.
CREATE FUNCTION public.project_hosted_tours_package_version(
  header public.consumer_package_quotation, source public.consumer_package_quotation_version
) RETURNS jsonb LANGUAGE sql SET search_path=pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('currency',source.currency,'totalMinor',source.total_minor,'services',
    jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'category',l.category_id,'availability',source.availability->l.line_id::text,
      'allocation',source.allocations->l.line_id::text)) ORDER BY l.position))
  FROM public.travel_request_service l
  WHERE (l.request_id,l.revision)=(header.request_id,header.request_revision)
  HAVING count(*) BETWEEN 1 AND 4 AND bool_and(l.category_id IN ('tours-experiences','hotels-stays','transport','bus-rentals'))
    AND bool_and(coalesce(source.availability->>l.line_id::text IN ('confirmed','conditional'),false))
$$;
REVOKE ALL ON FUNCTION public.project_hosted_tours_package_version(public.consumer_package_quotation,public.consumer_package_quotation_version) FROM PUBLIC;

CREATE FUNCTION public.hosted_tours_package_submission_live(
  tenant uuid, source public.consumer_package_quotation_version
) RETURNS boolean LANGUAGE sql SET search_path=pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.organization_membership m JOIN public."user" u ON u.id=m.user_id
    JOIN public.user_contact c ON c.user_id=u.id
    WHERE (m.organization_id,m.user_id)=(tenant,source.submitted_by) AND m.status='active'
      AND m.role IN ('owner','admin') AND u.status='active' AND u."emailVerified"
      AND c.phone_verified_at IS NOT NULL AND c.phone_e164 IS NOT NULL
      AND c.phone_verification_generation=source.submission_phone_generation
      AND (u.decision_auth_generation,m.decision_auth_generation)=(source.submission_auth_generation,source.submission_membership_generation)
    FOR SHARE OF u,m,c
  )
$$;
REVOKE ALL ON FUNCTION public.hosted_tours_package_submission_live(uuid,public.consumer_package_quotation_version) FROM PUBLIC;

CREATE FUNCTION public.read_hosted_tours_package_quotation(
  target_org uuid, target uuid, acting_session text, profile text, generation integer, fingerprint text, preparing_write boolean
) RETURNS TABLE (result jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, pg_temp SET lock_timeout='5s' AS $$
DECLARE binding record;
DECLARE header public.consumer_package_quotation;
DECLARE publication_live boolean;
BEGIN
  PERFORM 1 FROM public.hosted_tours_quote_actor(target_org,acting_session);
  IF NOT FOUND THEN RETURN; END IF;
  SELECT * INTO binding FROM public.lock_hosted_tours_quote_opportunity(target,target_org,profile,generation,fingerprint);
  IF NOT FOUND THEN RETURN; END IF;
  publication_live := public.lock_hosted_tours_quote_capability(generation,'publication');
  IF preparing_write THEN
    SELECT h.* INTO header FROM public.consumer_package_quotation h WHERE h.opportunity_id=target;
  ELSE
    SELECT h.* INTO header FROM public.consumer_package_quotation h WHERE h.opportunity_id=target FOR SHARE;
  END IF;
  IF NOT FOUND THEN RETURN QUERY SELECT '{}'::jsonb; RETURN; END IF;

  RETURN QUERY SELECT jsonb_build_object(
    'editVersion',header.edit_version,'draft',header.draft,'review',header.review,
    'reviewExpiresAt',header.review_expires_at,'updatedAt',header.updated_at,'publicationLive',publication_live,
    'versions',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'version',v.version,'sourceEditVersion',v.source_edit_version,'currency',v.currency,'totalMinor',v.total_minor,
      'availability',v.availability,'allocations',v.allocations,'submittedAt',v.published_at,'validUntil',v.valid_until,
      'withdrawnAt',w.withdrawn_at,'submissionLive',public.hosted_tours_package_submission_live(target_org,v),
      'publication',decision.state) ORDER BY v.version DESC)
      FROM public.consumer_package_quotation_version v
      LEFT JOIN public.consumer_package_quotation_withdrawal w USING(opportunity_id,version)
      LEFT JOIN LATERAL (SELECT e.state FROM public.consumer_package_publication_event e
        WHERE (e.opportunity_id,e.version)=(v.opportunity_id,v.version) ORDER BY e.sequence DESC LIMIT 1) decision ON true
      WHERE v.opportunity_id=target),'[]'::jsonb));
END
$$;
REVOKE ALL ON FUNCTION public.read_hosted_tours_package_quotation(uuid,uuid,text,text,integer,text,boolean) FROM PUBLIC;

CREATE FUNCTION public.write_hosted_tours_package_quotation(
  target_org uuid, target uuid, acting_session text, profile text, generation integer, fingerprint text,
  command text, expected_edit integer, expected_version integer, data jsonb, allow_publication boolean
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, pg_temp SET lock_timeout='5s' AS $$
DECLARE actor record;
DECLARE binding record;
DECLARE header public.consumer_package_quotation;
DECLARE latest public.consumer_package_quotation_version;
DECLARE terms jsonb;
DECLARE expiry timestamptz;
DECLARE projection jsonb;
DECLARE verb text;
DECLARE event_version integer;
DECLARE publication boolean := false;
BEGIN
  IF command IS NULL OR command NOT IN ('start','save','review','submit','revise','withdraw') THEN RETURN 'invalid'; END IF;
  SELECT * INTO actor FROM public.hosted_tours_quote_actor(target_org,acting_session);
  IF NOT FOUND THEN RETURN 'missing'; END IF;
  SELECT * INTO binding FROM public.lock_hosted_tours_quote_opportunity(target,target_org,profile,generation,fingerprint);
  IF NOT FOUND THEN RETURN 'missing'; END IF;
  IF command='submit' AND allow_publication THEN
    publication := public.lock_hosted_tours_quote_capability(generation,'publication');
  END IF;
  SELECT h.* INTO header FROM public.consumer_package_quotation h WHERE h.opportunity_id=target FOR UPDATE;

  IF command='start' THEN
    IF FOUND THEN RETURN 'ok'; END IF;
    IF public.hosted_tours_package_terms(binding.request_id,binding.request_revision,data,false) IS NULL
      THEN RETURN 'invalid'; END IF;
    INSERT INTO public.consumer_package_quotation(opportunity_id,organization_id,request_id,request_revision,created_by,draft)
      VALUES(target,target_org,binding.request_id,binding.request_revision,actor.user_id,data)
      ON CONFLICT(opportunity_id) DO NOTHING;
    IF NOT FOUND THEN RETURN 'ok'; END IF;
    verb := 'created';
  ELSE
    IF NOT FOUND THEN RETURN 'missing'; END IF;
    IF binding.expires_at<=clock_timestamp() THEN RETURN 'missing'; END IF;
    IF command='submit' AND EXISTS (SELECT 1 FROM public.consumer_package_quotation_version
      WHERE (opportunity_id,source_edit_version)=(target,expected_edit)) THEN RETURN 'ok'; END IF;
    IF command='withdraw' AND EXISTS (SELECT 1 FROM public.consumer_package_quotation_withdrawal
      WHERE (opportunity_id,version)=(target,expected_version)) THEN RETURN 'ok'; END IF;
    IF expected_edit IS DISTINCT FROM header.edit_version THEN RETURN 'conflict'; END IF;

    IF command IN ('review','save') THEN
      IF header.draft IS NULL THEN RETURN 'conflict'; END IF;
      terms := public.hosted_tours_package_terms(binding.request_id,binding.request_revision,data,command='review');
      IF terms IS NULL THEN RETURN 'invalid'; END IF;
      IF command='review' THEN
        expiry := least(binding.expires_at,clock_timestamp()+make_interval(hours=>(data->>'validityHours')::integer));
        verb := 'reviewed';
      ELSE
        terms := NULL;
        verb := 'draft_saved';
      END IF;
    ELSE
      SELECT v.* INTO latest FROM public.consumer_package_quotation_version v WHERE v.opportunity_id=target ORDER BY v.version DESC LIMIT 1;
      IF command='submit' THEN
        terms := public.hosted_tours_package_terms(binding.request_id,binding.request_revision,header.draft,true);
        IF terms IS NULL OR terms IS DISTINCT FROM header.review
          OR header.review_expires_at IS NULL OR header.review_expires_at<=clock_timestamp()
          OR header.review_expires_at>binding.expires_at
          OR coalesce(latest.version,0)>=20 THEN RETURN 'conflict'; END IF;
        INSERT INTO public.consumer_package_quotation_version(opportunity_id,version,source_edit_version,currency,total_minor,
          availability,allocations,valid_until,submitted_by,submission_auth_generation,submission_membership_generation,submission_phone_generation)
        VALUES(target,coalesce(latest.version,0)+1,header.edit_version,'NPR',(terms->>'totalMinor')::bigint,
          terms->'availability',nullif(terms->'allocations','null'::jsonb),header.review_expires_at,
          actor.user_id,actor.account_generation,actor.membership_generation,actor.phone_generation)
        RETURNING * INTO latest;
        IF publication THEN projection := public.project_hosted_tours_package_version(header,latest); END IF;
        INSERT INTO public.consumer_package_publication_event(opportunity_id,version,sequence,state,reason,projection,generation)
          VALUES(target,latest.version,1,CASE WHEN projection IS NULL THEN 'held' ELSE 'published' END,
            CASE WHEN NOT publication THEN 'category_unavailable' WHEN projection IS NULL THEN 'policy_concern' END,
            projection,generation);
        data := NULL;
        terms := NULL;
        verb := 'submitted';
      ELSE
        IF latest.version IS NULL OR latest.version IS DISTINCT FROM expected_version THEN RETURN 'conflict'; END IF;
        IF command='revise' THEN
          IF header.draft IS NOT NULL OR latest.version>=20 THEN RETURN 'conflict'; END IF;
          IF public.hosted_tours_package_terms(binding.request_id,binding.request_revision,data,false) IS NULL
            THEN RETURN 'invalid'; END IF;
          verb := 'revised';
        ELSE
          IF latest.valid_until<=clock_timestamp() THEN RETURN 'conflict'; END IF;
          INSERT INTO public.consumer_package_quotation_withdrawal(opportunity_id,version,withdrawn_by)
            VALUES(target,latest.version,actor.user_id);
          data := header.draft;
          verb := 'withdrawn';
        END IF;
      END IF;
      event_version := latest.version;
    END IF;
    UPDATE public.consumer_package_quotation SET draft=data,review=terms,review_expires_at=expiry,
      edit_version=edit_version+1,updated_at=clock_timestamp() WHERE opportunity_id=target;
  END IF;
  INSERT INTO public.audit_event(actor_id,action,resource_type,resource_id,organization_id,metadata)
    VALUES(actor.user_id,'hosted_tours_package_quotation.'||verb,'hosted_tours_package_quotation',target::text,target_org,
      jsonb_strip_nulls(jsonb_build_object('version',event_version,'pilotGeneration',generation)));
  IF binding.expires_at<=clock_timestamp() OR (command='submit' AND latest.valid_until<=clock_timestamp()) OR NOT EXISTS (
    SELECT 1 FROM public.hosted_tours_quote_actor(target_org,acting_session)
  ) THEN RAISE EXCEPTION 'Hosted package authority expired' USING ERRCODE='42501'; END IF;
  RETURN 'ok';
END
$$;
REVOKE ALL ON FUNCTION public.write_hosted_tours_package_quotation(uuid,uuid,text,text,integer,text,text,integer,integer,jsonb,boolean) FROM PUBLIC;

CREATE FUNCTION public.protect_hosted_tours_quotation_audit() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog, pg_temp AS $$
BEGIN
  IF (NEW.resource_type='hosted_tours_package_quotation' OR NEW.action LIKE 'hosted_tours_package_quotation.%')
      AND current_user<>pg_get_userbyid((SELECT relowner FROM pg_class WHERE oid='public.audit_event'::regclass)) THEN
    RAISE EXCEPTION 'Hosted quotation audit requires the scoped operation' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.protect_hosted_tours_quotation_audit() FROM PUBLIC;
CREATE TRIGGER protect_hosted_tours_quotation_audit BEFORE INSERT ON public.audit_event
  FOR EACH ROW EXECUTE FUNCTION public.protect_hosted_tours_quotation_audit();

CREATE FUNCTION public.read_hosted_tours_package_offer(
  target_request uuid, reference uuid, target_version integer, acting_session text,
  profile text, target_generation integer, fingerprint text
) RETURNS TABLE (offer jsonb, binding jsonb, tenant uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, pg_temp SET lock_timeout='5s' AS $$
DECLARE actor_id text;
DECLARE header public.consumer_package_quotation;
DECLARE source public.consumer_package_quotation_version;
DECLARE live record;
BEGIN
  SELECT u.id INTO actor_id FROM public."session" s JOIN public."user" u ON u.id=s."userId"
    JOIN public.user_contact c ON c.user_id=u.id
    JOIN public.travel_request q ON q.customer_id=u.id
    WHERE s.id=acting_session AND s."expiresAt">clock_timestamp() AND u.status='active' AND u."emailVerified"
      AND c.phone_e164 IS NOT NULL AND c.phone_verified_at IS NOT NULL AND q.id=target_request
    FOR SHARE OF s,u,c;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT h.* INTO header FROM public.consumer_package_quotation h
    WHERE (h.request_id,h.public_reference)=(target_request,reference);
  IF NOT FOUND THEN RETURN; END IF;
  SELECT * INTO live FROM public.lock_hosted_tours_quote_opportunity(
    header.opportunity_id,header.organization_id,profile,target_generation,fingerprint);
  IF NOT FOUND OR live.owner_id<>actor_id OR NOT public.lock_hosted_tours_quote_capability(target_generation,'publication')
    THEN RETURN; END IF;
  PERFORM 1 FROM public.consumer_package_quotation h WHERE h.opportunity_id=header.opportunity_id FOR SHARE;

  SELECT v.* INTO source FROM public.consumer_package_quotation_version v
    WHERE v.opportunity_id=header.opportunity_id ORDER BY v.version DESC LIMIT 1;
  IF NOT FOUND OR source.version<>target_version OR source.valid_until<=clock_timestamp()
    OR EXISTS (SELECT 1 FROM public.consumer_package_quotation_withdrawal w
      WHERE (w.opportunity_id,w.version)=(source.opportunity_id,source.version))
    OR NOT public.hosted_tours_package_submission_live(header.organization_id,source) THEN RETURN; END IF;

  RETURN QUERY SELECT e.projection||jsonb_build_object('reference',reference,'version',target_version,'validUntil',source.valid_until),
    to_jsonb(live), header.organization_id
  FROM public.consumer_package_publication_event e
  WHERE (e.opportunity_id,e.version,e.generation)=(source.opportunity_id,source.version,target_generation)
    AND e.state IN ('published','released') AND e.projection IS NOT NULL;
END
$$;
REVOKE ALL ON FUNCTION public.read_hosted_tours_package_offer(uuid,uuid,integer,text,text,integer,text) FROM PUBLIC;

CREATE FUNCTION public.hosted_tours_quote_exception_actor(operator_session text, target_generation integer)
RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog, pg_temp SET lock_timeout='5s' AS $$
  SELECT u.id
  FROM public."session" s JOIN public."user" u ON u.id=s."userId"
  JOIN public.platform_administrator p ON p.user_id=u.id
  JOIN public.operator_assurance a ON (a.session_id,a.user_id,a.grant_id,a.auth_generation)=(s.id,u.id,p.grant_id,u.decision_auth_generation)
  JOIN public.operator_totp_credential t ON (t.id,t.user_id,t.grant_id)=(a.totp_credential_id,u.id,p.grant_id)
  JOIN public.hosted_tours_quote_exception_grant g ON (g.generation,g.operator_id,g.grant_id,g.auth_generation)
    =(target_generation,u.id,p.grant_id,u.decision_auth_generation)
  WHERE s.id=operator_session AND least(s."expiresAt",a.expires_at,a.verified_at+interval '5 minutes')>clock_timestamp()
    AND u.status='active' AND u."emailVerified" AND g.revoked_at IS NULL AND t.revoked_at IS NULL
    AND NOT a.recovery AND a.verified_at<=clock_timestamp() AND a.verification_origin='https://ghumioo.com' AND t.origin=a.verification_origin
    AND NOT EXISTS (SELECT 1 FROM public.organization_membership m WHERE m.user_id=u.id AND m.status='active')
  FOR SHARE OF s,u,p,g,a,t
$$;
REVOKE ALL ON FUNCTION public.hosted_tours_quote_exception_actor(text,integer) FROM PUBLIC;

CREATE FUNCTION public.hosted_tours_package_exception(
  reference uuid, target_version integer, acting_session text, profile text, target_generation integer, fingerprint text,
  command text, allow_publication boolean
) RETURNS TABLE (result jsonb,binding jsonb,tenant uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, pg_temp SET lock_timeout='5s' AS $$
DECLARE acting text;
DECLARE initial record;
DECLARE header public.consumer_package_quotation;
DECLARE source public.consumer_package_quotation_version;
DECLARE live record;
DECLARE current_state text;
DECLARE safe_terms jsonb;
BEGIN
  IF command IS NULL OR command NOT IN ('list','read','release','reject') THEN RETURN; END IF;
  acting := public.hosted_tours_quote_exception_actor(acting_session,target_generation);
  IF acting IS NULL THEN RETURN; END IF;
  IF command='list' THEN RETURN QUERY SELECT '{}'::jsonb,NULL::jsonb,NULL::uuid; END IF;

  FOR initial IN
    SELECT h.opportunity_id,h.organization_id FROM public.consumer_package_quotation h
    JOIN public.supplier_opportunity g ON g.id=h.opportunity_id
    WHERE g.hosted_issuance_generation=target_generation AND (command='list' OR h.public_reference=reference)
      AND EXISTS (SELECT 1 FROM public.consumer_package_publication_event e
        WHERE e.opportunity_id=h.opportunity_id AND e.state='held' AND e.generation=target_generation
          AND NOT EXISTS (SELECT 1 FROM public.consumer_package_publication_event next
            WHERE (next.opportunity_id,next.version)=(e.opportunity_id,e.version) AND next.sequence>e.sequence))
    ORDER BY h.organization_id,h.request_id,h.opportunity_id LIMIT 25
  LOOP
    SELECT * INTO live FROM public.lock_hosted_tours_quote_opportunity(
      initial.opportunity_id,initial.organization_id,profile,target_generation,fingerprint);
    IF NOT FOUND OR acting=live.owner_id OR EXISTS (SELECT 1 FROM public.organization_membership m
      WHERE (m.organization_id,m.user_id)=(initial.organization_id,acting)) THEN CONTINUE; END IF;
    IF command='release' AND (NOT coalesce(allow_publication,false) OR NOT
      public.lock_hosted_tours_quote_capability(target_generation,'publication')) THEN RETURN; END IF;

    SELECT h.* INTO header FROM public.consumer_package_quotation h WHERE h.opportunity_id=initial.opportunity_id FOR UPDATE;
    SELECT v.* INTO source FROM public.consumer_package_quotation_version v WHERE v.opportunity_id=header.opportunity_id
      ORDER BY v.version DESC LIMIT 1;
    IF NOT FOUND OR (command<>'list' AND source.version IS DISTINCT FROM target_version)
      OR source.valid_until<=clock_timestamp() OR source.submitted_by=acting
      OR NOT public.hosted_tours_package_submission_live(header.organization_id,source)
      OR EXISTS (SELECT 1 FROM public.consumer_package_quotation_withdrawal w
        WHERE (w.opportunity_id,w.version)=(source.opportunity_id,source.version)) THEN CONTINUE; END IF;
    SELECT e.state INTO current_state FROM public.consumer_package_publication_event e
      WHERE (e.opportunity_id,e.version,e.generation)=(source.opportunity_id,source.version,target_generation)
      ORDER BY e.sequence DESC LIMIT 1;
    IF current_state IS DISTINCT FROM 'held' THEN CONTINUE; END IF;

    safe_terms := public.project_hosted_tours_package_version(header,source);
    IF command IN ('release','reject') THEN
      IF command='release' AND safe_terms IS NULL THEN RETURN; END IF;
      INSERT INTO public.consumer_package_publication_event(opportunity_id,version,sequence,state,reason,projection,reviewer_id,generation)
        VALUES(source.opportunity_id,source.version,2,CASE WHEN command='release' THEN 'released' ELSE 'rejected' END,
          CASE WHEN command='reject' THEN 'policy_concern' END,CASE WHEN command='release' THEN safe_terms END,acting,target_generation);
      INSERT INTO public.audit_event(actor_id,action,resource_type,resource_id,organization_id,metadata)
        VALUES(acting,'hosted_tours_package_quotation.'||command,'hosted_tours_package_quotation',
          source.opportunity_id::text,header.organization_id,jsonb_build_object('version',source.version,'pilotGeneration',target_generation));
      IF source.valid_until<=clock_timestamp() OR live.expires_at<=clock_timestamp()
        OR public.hosted_tours_quote_exception_actor(acting_session,target_generation) IS DISTINCT FROM acting
      THEN RAISE EXCEPTION 'Package exception authority expired' USING ERRCODE='42501'; END IF;
    END IF;
    RETURN QUERY SELECT jsonb_build_object('reference',header.public_reference,'version',source.version,
      'validUntil',source.valid_until,'terms',safe_terms,'state',current_state),to_jsonb(live),header.organization_id;
  END LOOP;
END
$$;
REVOKE ALL ON FUNCTION public.hosted_tours_package_exception(uuid,integer,text,text,integer,text,text,boolean) FROM PUBLIC;

-- Down Migration
DO $$ BEGIN
  RAISE EXCEPTION 'Hosted Tours package quotation is forward-only';
END $$;
