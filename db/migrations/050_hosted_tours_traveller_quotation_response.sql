-- Up Migration
ALTER TABLE public.hosted_tours_quotation_capability
  DROP CONSTRAINT hosted_tours_quotation_capability_capability_check,
  ADD CHECK (capability IN ('authoring','publication','comparison','response'));

ALTER TABLE public.consumer_package_quotation ADD UNIQUE (opportunity_id,public_reference);
ALTER TABLE public.supplier_opportunity ADD UNIQUE (id,hosted_issuance_generation);

CREATE TABLE public.hosted_tours_package_response_request (
  opportunity_id uuid NOT NULL,
  version integer NOT NULL,
  reference uuid NOT NULL,
  organization_id uuid NOT NULL,
  generation integer NOT NULL REFERENCES public.hosted_tours_pilot_authority(generation),
  request_id uuid NOT NULL,
  revision integer NOT NULL,
  traveller_id text NOT NULL,
  policy_version text GENERATED ALWAYS AS ('travel-opportunity-package-v1'::text) STORED,
  kind text NOT NULL CHECK (kind IN ('follow_up','reconfirmation')),
  requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (opportunity_id,version),
  UNIQUE (opportunity_id,version,kind),
  FOREIGN KEY (request_id,traveller_id) REFERENCES public.travel_request(id,customer_id),
  FOREIGN KEY (opportunity_id,organization_id,request_id,revision,policy_version)
    REFERENCES public.supplier_opportunity(id,organization_id,request_id,revision,policy_version),
  FOREIGN KEY (opportunity_id,generation) REFERENCES public.supplier_opportunity(id,hosted_issuance_generation),
  FOREIGN KEY (opportunity_id,reference) REFERENCES public.consumer_package_quotation(opportunity_id,public_reference),
  FOREIGN KEY (opportunity_id,version) REFERENCES public.consumer_package_quotation_version(opportunity_id,version)
);

CREATE TABLE public.hosted_tours_package_response_outcome (
  opportunity_id uuid NOT NULL,
  version integer NOT NULL,
  kind text NOT NULL,
  outcome text NOT NULL,
  schedules jsonb NOT NULL CHECK (jsonb_typeof(schedules)='object' AND octet_length(schedules::text)<=1024),
  responder_id text NOT NULL REFERENCES public."user"(id),
  account_generation integer NOT NULL CHECK (account_generation>=0),
  membership_generation integer NOT NULL CHECK (membership_generation>=0),
  phone_generation integer NOT NULL CHECK (phone_generation>=0),
  responded_at timestamptz NOT NULL,
  valid_until timestamptz NOT NULL CHECK (valid_until>responded_at),
  PRIMARY KEY (opportunity_id,version),
  FOREIGN KEY (opportunity_id,version,kind)
    REFERENCES public.hosted_tours_package_response_request(opportunity_id,version,kind),
  CHECK ((kind='follow_up' AND outcome='acknowledged') OR
         (kind='reconfirmation' AND outcome IN ('confirmed','declined'))),
  CHECK (outcome='confirmed' OR schedules='{}'::jsonb)
);

REVOKE ALL ON public.hosted_tours_package_response_request,public.hosted_tours_package_response_outcome FROM PUBLIC;
CREATE TRIGGER retain_hosted_tours_response_request BEFORE UPDATE OR DELETE
  ON public.hosted_tours_package_response_request FOR EACH ROW EXECUTE FUNCTION public.retain_package_publication_event();
CREATE TRIGGER retain_hosted_tours_response_outcome BEFORE UPDATE OR DELETE
  ON public.hosted_tours_package_response_outcome FOR EACH ROW EXECUTE FUNCTION public.retain_package_publication_event();

-- Called only by scoped entry points. The owner for a supplier read comes from
-- the locked opportunity, while the owner for traveller operations comes from the session.
CREATE FUNCTION public.lock_hosted_tours_comparison_scope(
  target uuid, target_revision integer, traveller text, profile text, pilot_generation integer, fingerprint text
) RETURNS timestamptz
LANGUAGE plpgsql SET search_path=pg_catalog, pg_temp AS $$
DECLARE consent record;
BEGIN
  SELECT c.expires_at,c.hosted_anchor_key,c.hosted_anchor_revision,s.tour_line_id,u.decision_auth_generation
    INTO consent
    FROM public.travel_request q
    JOIN public.consumer_package_scope s ON (s.request_id,s.revision)=(q.id,q.revision)
    JOIN public.travel_opportunity_consent c ON (c.request_id,c.revision,c.policy_version,c.granted_by)
      =(q.id,q.revision,'travel-opportunity-package-v1',q.customer_id)
    JOIN public."user" u ON u.id=q.customer_id
   WHERE (q.id,q.revision,q.customer_id,q.status)=(target,target_revision,traveller,'submitted')
     AND c.hosted_tours_generation=pilot_generation AND c.withdrawn_at IS NULL;
  IF NOT FOUND OR NOT public.lock_hosted_tours_match_binding(target,target_revision,consent.tour_line_id,
    consent.decision_auth_generation,profile,pilot_generation,fingerprint,consent.hosted_anchor_key,consent.hosted_anchor_revision)
    OR NOT public.lock_hosted_tours_quote_capability(pilot_generation,'publication')
    OR NOT public.lock_hosted_tours_quote_capability(pilot_generation,'comparison')
  THEN RETURN NULL; END IF;
  RETURN (SELECT least(consent.expires_at,min(public.consumer_line_deadline(q.updated_at,r.departure_date,l.service_schedule)))
    FROM public.travel_request q JOIN public.travel_request_revision r ON (r.request_id,r.revision)=(q.id,q.revision)
    JOIN public.travel_request_service l ON (l.request_id,l.revision)=(r.request_id,r.revision)
    WHERE (q.id,q.revision)=(target,target_revision));
END
$$;
REVOKE ALL ON FUNCTION public.lock_hosted_tours_comparison_scope(uuid,integer,text,text,integer,text) FROM PUBLIC;

CREATE FUNCTION public.hosted_tours_response_traveller(acting_session text)
RETURNS text LANGUAGE sql SET search_path=pg_catalog, pg_temp AS $$
  SELECT u.id FROM public."session" s JOIN public."user" u ON u.id=s."userId"
    JOIN public.user_contact c ON c.user_id=u.id
  WHERE s.id=acting_session AND s."expiresAt">clock_timestamp()
    AND u.status='active' AND u."emailVerified" AND c.phone_verified_at IS NOT NULL AND c.phone_e164 IS NOT NULL
  FOR SHARE OF s,u,c
$$;
REVOKE ALL ON FUNCTION public.hosted_tours_response_traveller(text) FROM PUBLIC;

-- Use the 049 opportunity and submission checks for both actors. The exact
-- immutable publication must still match the 049 projection of its source.
CREATE FUNCTION public.lock_hosted_tours_response_offer(
  target uuid, target_org uuid, target_version integer, profile text, pilot_generation integer, fingerprint text
) RETURNS TABLE (offer jsonb,binding jsonb,tenant uuid,expires_at timestamptz)
LANGUAGE plpgsql SET search_path=pg_catalog, pg_temp AS $$
DECLARE live record;
DECLARE header public.consumer_package_quotation;
DECLARE source public.consumer_package_quotation_version;
DECLARE deadline timestamptz;
BEGIN
  SELECT * INTO live FROM public.lock_hosted_tours_quote_opportunity(target,target_org,profile,pilot_generation,fingerprint);
  IF NOT FOUND THEN RETURN; END IF;
  deadline := public.lock_hosted_tours_comparison_scope(live.request_id,live.request_revision,live.owner_id,profile,pilot_generation,fingerprint);
  IF deadline IS NULL THEN RETURN; END IF;
  SELECT h.* INTO header FROM public.consumer_package_quotation h WHERE h.opportunity_id=target FOR SHARE;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT v.* INTO source FROM public.consumer_package_quotation_version v
    WHERE v.opportunity_id=target ORDER BY v.version DESC LIMIT 1;
  IF NOT FOUND OR (target_version IS NOT NULL AND source.version<>target_version)
    OR EXISTS (SELECT 1 FROM public.consumer_package_quotation_withdrawal w WHERE (w.opportunity_id,w.version)=(target,source.version))
    OR NOT public.hosted_tours_package_submission_live(target_org,source)
  THEN RETURN; END IF;
  deadline := least(deadline,live.expires_at,source.valid_until);
  IF deadline<=clock_timestamp() THEN RETURN; END IF;
  RETURN QUERY SELECT e.projection||jsonb_build_object('reference',header.public_reference,
      'version',source.version,'validUntil',source.valid_until),to_jsonb(live),target_org,deadline
    FROM public.consumer_package_publication_event e
   WHERE (e.opportunity_id,e.version,e.generation)=(target,source.version,pilot_generation)
     AND e.state IN ('published','released') AND e.projection IS NOT NULL
     AND e.projection=public.project_hosted_tours_package_version(header,source);
END
$$;
REVOKE ALL ON FUNCTION public.lock_hosted_tours_response_offer(uuid,uuid,integer,text,integer,text) FROM PUBLIC;

CREATE FUNCTION public.discover_hosted_tours_package_offers(
  target uuid, target_revision integer, acting_session text, profile text, pilot_generation integer, fingerprint text
) RETURNS TABLE (offer jsonb,binding jsonb,tenant uuid,expires_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, pg_temp SET lock_timeout='5s' AS $$
DECLARE traveller text;
DECLARE deadline timestamptz;
DECLARE organizations uuid[];
DECLARE offers jsonb;
BEGIN
  traveller := public.hosted_tours_response_traveller(acting_session);
  IF NOT EXISTS (SELECT 1 FROM public.travel_request q
    WHERE (q.id,q.revision,q.customer_id,q.status)=(target,target_revision,traveller,'submitted')) THEN RETURN; END IF;

  -- Acquire all participating organization locks before request/consent locks,
  -- in the same stable order even if suppliers have authored multiple headers.
  SELECT array_agg(locked.id) INTO organizations FROM (
    SELECT o.id FROM public.organization o WHERE EXISTS (SELECT 1 FROM public.consumer_package_quotation h
      JOIN public.supplier_opportunity g ON g.id=h.opportunity_id
      WHERE (h.request_id,h.request_revision,h.organization_id,g.hosted_issuance_generation)
        =(target,target_revision,o.id,pilot_generation))
    ORDER BY o.id FOR SHARE OF o
  ) locked;

  deadline := public.lock_hosted_tours_comparison_scope(target,target_revision,traveller,profile,pilot_generation,fingerprint);
  IF deadline IS NULL OR deadline<=clock_timestamp() THEN RETURN; END IF;
  SELECT jsonb_agg(to_jsonb(live)) INTO offers FROM (
    SELECT h.opportunity_id,h.organization_id FROM public.consumer_package_quotation h
    JOIN public.supplier_opportunity g ON g.id=h.opportunity_id
    WHERE (h.request_id,h.request_revision,g.hosted_issuance_generation)=(target,target_revision,pilot_generation)
      AND h.organization_id=ANY(organizations)
    ORDER BY h.organization_id,h.opportunity_id
  ) candidate CROSS JOIN LATERAL public.lock_hosted_tours_response_offer(
    candidate.opportunity_id,candidate.organization_id,NULL,profile,pilot_generation,fingerprint) live;
  IF deadline<=clock_timestamp() OR public.hosted_tours_response_traveller(acting_session) IS DISTINCT FROM traveller THEN RETURN; END IF;
  -- A single empty marker represents an authorized request, even before any offer exists.
  RETURN QUERY SELECT NULL::jsonb,NULL::jsonb,NULL::uuid,deadline;
  RETURN QUERY SELECT live.offer,live.binding,live.tenant,live.expires_at
    FROM jsonb_to_recordset(offers) AS live(offer jsonb,binding jsonb,tenant uuid,expires_at timestamptz)
    WHERE live.expires_at>clock_timestamp();
END
$$;
REVOKE ALL ON FUNCTION public.discover_hosted_tours_package_offers(uuid,integer,text,text,integer,text) FROM PUBLIC;

CREATE FUNCTION public.hosted_tours_package_response_state(target uuid,target_version integer)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog, pg_temp AS $$
DECLARE question public.hosted_tours_package_response_request;
DECLARE answer public.hosted_tours_package_response_outcome;
DECLARE status text;
BEGIN
  SELECT r.* INTO question FROM public.hosted_tours_package_response_request r
    WHERE (r.opportunity_id,r.version)=(target,target_version);
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT a.* INTO answer FROM public.hosted_tours_package_response_outcome a
    WHERE (a.opportunity_id,a.version)=(target,target_version);
  status := coalesce(answer.outcome,'pending');
  IF status='confirmed' THEN
    PERFORM 1 FROM public."user" u JOIN public.user_contact c ON c.user_id=u.id
      JOIN public.organization_membership m ON (m.user_id,m.organization_id)=(u.id,question.organization_id)
      WHERE u.id=answer.responder_id AND u.status='active' AND u."emailVerified" AND c.phone_e164 IS NOT NULL
        AND c.phone_verified_at IS NOT NULL AND m.status='active' AND m.role IN ('owner','admin')
        AND (u.decision_auth_generation,m.decision_auth_generation,c.phone_verification_generation)
          =(answer.account_generation,answer.membership_generation,answer.phone_generation)
      FOR SHARE OF u,c,m;
    IF NOT FOUND OR answer.valid_until<=clock_timestamp() THEN status := 'confirmation_unavailable'; END IF;
  END IF;
  RETURN jsonb_build_object('kind',question.kind,'status',status,'requestedAt',question.requested_at,
    'schedules',CASE WHEN status='confirmed' THEN answer.schedules ELSE NULL END);
END
$$;
REVOKE ALL ON FUNCTION public.hosted_tours_package_response_state(uuid,integer) FROM PUBLIC;

CREATE FUNCTION public.traveller_hosted_tours_package_response(
  target_request uuid,target_revision integer,reference uuid,target_version integer,acting_session text,
  profile text,pilot_generation integer,fingerprint text,command text
) RETURNS TABLE (offer jsonb,binding jsonb,tenant uuid,expires_at timestamptz,response jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, pg_temp SET lock_timeout='5s' AS $$
DECLARE traveller text;
DECLARE header public.consumer_package_quotation;
DECLARE live record;
DECLARE kind text;
DECLARE result jsonb;
BEGIN
  IF command IS NULL OR command NOT IN ('read','follow_up','reconfirmation') OR target_version IS NULL THEN RETURN; END IF;
  traveller := public.hosted_tours_response_traveller(acting_session);
  IF NOT EXISTS (SELECT 1 FROM public.travel_request q
    WHERE (q.id,q.revision,q.customer_id,q.status)=(target_request,target_revision,traveller,'submitted')) THEN RETURN; END IF;
  SELECT h.* INTO header FROM public.consumer_package_quotation h
    WHERE (h.request_id,h.request_revision,h.public_reference)=(target_request,target_revision,reference);
  IF NOT FOUND THEN RETURN; END IF;
  SELECT * INTO live FROM public.lock_hosted_tours_response_offer(
    header.opportunity_id,header.organization_id,target_version,profile,pilot_generation,fingerprint);
  IF NOT FOUND OR live.binding->>'owner_id'<>traveller
    OR NOT public.lock_hosted_tours_quote_capability(pilot_generation,'response') THEN RETURN; END IF;
  IF command<>'read' THEN
    kind := CASE WHEN live.offer->'services' @> '[{"availability":"conditional"}]'::jsonb THEN 'reconfirmation' ELSE 'follow_up' END;
    IF command<>kind OR live.expires_at<=clock_timestamp() THEN RETURN; END IF;
    INSERT INTO public.hosted_tours_package_response_request
      (opportunity_id,version,reference,organization_id,generation,request_id,revision,traveller_id,kind)
      VALUES (header.opportunity_id,target_version,header.public_reference,header.organization_id,pilot_generation,
        target_request,target_revision,traveller,kind)
      ON CONFLICT ON CONSTRAINT hosted_tours_package_response_request_pkey DO NOTHING;
    IF FOUND THEN
      INSERT INTO public.audit_event(actor_id,action,resource_type,resource_id,metadata)
        VALUES(traveller,'hosted_tours_package_quotation.response_requested','hosted_tours_package_quotation',
          header.opportunity_id::text,jsonb_build_object('version',target_version,'pilotGeneration',pilot_generation,'kind',kind));
    END IF;
  END IF;
  result := public.hosted_tours_package_response_state(header.opportunity_id,target_version);
  IF live.expires_at<=clock_timestamp() OR public.hosted_tours_response_traveller(acting_session) IS DISTINCT FROM traveller THEN
    RAISE EXCEPTION 'Package response authorization expired' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT live.offer,live.binding,live.tenant,live.expires_at,result;
END
$$;
REVOKE ALL ON FUNCTION public.traveller_hosted_tours_package_response(uuid,integer,uuid,integer,text,text,integer,text,text) FROM PUBLIC;

CREATE FUNCTION public.supplier_hosted_tours_package_response(
  target_org uuid,target uuid,target_version integer,acting_session text,profile text,
  pilot_generation integer,fingerprint text,command text,proposed_dates jsonb
) RETURNS TABLE (offer jsonb,binding jsonb,tenant uuid,expires_at timestamptz,response jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, pg_temp SET lock_timeout='5s' AS $$
DECLARE actor record;
DECLARE live record;
DECLARE question public.hosted_tours_package_response_request;
DECLARE answer public.hosted_tours_package_response_outcome;
DECLARE decided_at timestamptz;
DECLARE deadline timestamptz;
DECLARE exact_dates jsonb;
DECLARE result jsonb;
BEGIN
  IF command IS NULL OR command NOT IN ('read','acknowledged','confirmed','declined') OR target_version IS NULL
    OR jsonb_typeof(proposed_dates) IS DISTINCT FROM 'object' OR octet_length(proposed_dates::text)>1024
    OR (command<>'confirmed' AND proposed_dates<>'{}'::jsonb) THEN RETURN; END IF;
  PERFORM 1 FROM public.organization o WHERE o.id=target_org AND o.type='supplier' AND o.status='active' FOR SHARE;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT * INTO actor FROM public.hosted_tours_quote_actor(target_org,acting_session);
  IF NOT FOUND THEN RETURN; END IF;
  SELECT * INTO live FROM public.lock_hosted_tours_response_offer(target,target_org,target_version,profile,pilot_generation,fingerprint);
  IF NOT FOUND OR actor.user_id=live.binding->>'owner_id'
    OR NOT public.lock_hosted_tours_quote_capability(pilot_generation,'response') THEN RETURN; END IF;
  IF command<>'read' THEN
    SELECT r.* INTO question FROM public.hosted_tours_package_response_request r
      WHERE (r.opportunity_id,r.version,r.organization_id,r.generation)=(target,target_version,target_org,pilot_generation);
    IF NOT FOUND OR (question.kind='follow_up')<>(command='acknowledged') THEN RETURN; END IF;

    decided_at := clock_timestamp();
    deadline := live.expires_at;
    exact_dates := proposed_dates;
    IF command='confirmed' THEN
      IF NOT public.validate_package_confirmation_dates(question.request_id,question.revision,proposed_dates,
        (decided_at AT TIME ZONE 'Asia/Kathmandu')::date)
      THEN RAISE EXCEPTION 'Use future service dates matching the requested duration and itinerary' USING ERRCODE='22023'; END IF;
      -- Exact dates for fixed services come from the frozen revision. The
      -- supplier supplies only the flexible service ranges under the 026 rules.
      SELECT proposed_dates||coalesce(jsonb_object_agg(fixed.category_id,jsonb_build_object(
        'start',fixed.starts,'end',coalesce(fixed.ends,fixed.starts))),'{}'::jsonb) INTO exact_dates
      FROM (
        SELECT l.category_id,coalesce(l.service_schedule #>> '{dates,start}',to_char(r.departure_date,'YYYY-MM-DD')) AS starts,
          CASE WHEN l.service_schedule #>> '{dates,mode}'='exact' THEN nullif(l.service_schedule #>> '{dates,end}','')
            ELSE to_char(r.return_date,'YYYY-MM-DD') END AS ends
        FROM public.travel_request_service l JOIN public.travel_request_revision r USING (request_id,revision)
        WHERE (l.request_id,l.revision)=(question.request_id,question.revision)
          AND coalesce(l.service_schedule #>> '{dates,mode}',r.date_mode)='exact'
      ) fixed;
      deadline := least(deadline,(SELECT min((d.value->>'start')::date::timestamp AT TIME ZONE 'Asia/Kathmandu')
        FROM jsonb_each(exact_dates) d));
    END IF;
    IF deadline<=decided_at THEN RETURN; END IF;
    INSERT INTO public.hosted_tours_package_response_outcome
      (opportunity_id,version,kind,outcome,schedules,responder_id,account_generation,membership_generation,phone_generation,responded_at,valid_until)
      VALUES(target,target_version,question.kind,command,exact_dates,actor.user_id,actor.account_generation,
        actor.membership_generation,actor.phone_generation,decided_at,deadline)
      ON CONFLICT ON CONSTRAINT hosted_tours_package_response_outcome_pkey DO NOTHING;
    IF FOUND THEN
      INSERT INTO public.audit_event(actor_id,action,resource_type,resource_id,organization_id,metadata)
        VALUES(actor.user_id,'hosted_tours_package_quotation.response_handled','hosted_tours_package_quotation',
          target::text,target_org,jsonb_build_object('version',target_version,'pilotGeneration',pilot_generation,'outcome',command));
    ELSE
      SELECT a.* INTO answer FROM public.hosted_tours_package_response_outcome a
        WHERE (a.opportunity_id,a.version)=(target,target_version);
      IF (answer.outcome,answer.schedules) IS DISTINCT FROM (command,exact_dates) THEN
        RAISE EXCEPTION 'This response has already been handled' USING ERRCODE='23505';
      END IF;
    END IF;
    IF deadline<=clock_timestamp() THEN RAISE EXCEPTION 'Package response authorization expired' USING ERRCODE='42501'; END IF;
  END IF;
  result := public.hosted_tours_package_response_state(target,target_version);
  IF live.expires_at<=clock_timestamp() OR NOT EXISTS (SELECT 1 FROM public.hosted_tours_quote_actor(target_org,acting_session))
  THEN RAISE EXCEPTION 'Package response authorization expired' USING ERRCODE='42501'; END IF;
  RETURN QUERY SELECT live.offer,live.binding,live.tenant,live.expires_at,result;
END
$$;
REVOKE ALL ON FUNCTION public.supplier_hosted_tours_package_response(uuid,uuid,integer,text,text,integer,text,text,jsonb) FROM PUBLIC;

-- Down Migration
DO $$ BEGIN
  RAISE EXCEPTION 'Hosted Tours traveller quotation response is forward-only';
END $$;
