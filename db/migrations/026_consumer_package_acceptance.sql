-- Up Migration
ALTER TABLE consumer_package_quotation ADD UNIQUE (request_id,request_revision,opportunity_id);

CREATE TABLE consumer_package_selection (
  request_id uuid NOT NULL,
  request_revision integer NOT NULL,
  opportunity_id uuid NOT NULL,
  version integer NOT NULL,
  customer_id text NOT NULL,
  PRIMARY KEY (request_id,request_revision),
  FOREIGN KEY (request_id,customer_id) REFERENCES travel_request(id,customer_id),
  FOREIGN KEY (request_id,request_revision,opportunity_id)
    REFERENCES consumer_package_quotation(request_id,request_revision,opportunity_id),
  FOREIGN KEY (opportunity_id,version) REFERENCES consumer_package_quotation_version(opportunity_id,version)
);

CREATE TABLE consumer_package_reconfirmation (
  request_id uuid NOT NULL,
  request_revision integer NOT NULL,
  opportunity_id uuid NOT NULL,
  version integer NOT NULL,
  customer_id text NOT NULL,
  requested_at timestamptz NOT NULL,
  PRIMARY KEY (opportunity_id,version),
  FOREIGN KEY (request_id,customer_id) REFERENCES travel_request(id,customer_id),
  FOREIGN KEY (request_id,request_revision,opportunity_id)
    REFERENCES consumer_package_quotation(request_id,request_revision,opportunity_id),
  FOREIGN KEY (opportunity_id,version) REFERENCES consumer_package_quotation_version(opportunity_id,version)
);

CREATE TABLE consumer_package_reconfirmation_response (
  opportunity_id uuid NOT NULL,
  version integer NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('confirmed','declined')),
  schedules jsonb NOT NULL CHECK (jsonb_typeof(schedules) = 'object' AND octet_length(schedules::text) <= 1024),
  actor_id text NOT NULL REFERENCES "user"(id),
  actor_generation integer NOT NULL,
  membership_generation integer NOT NULL,
  responded_at timestamptz NOT NULL,
  valid_until timestamptz NOT NULL CHECK (valid_until > responded_at),
  PRIMARY KEY (opportunity_id,version),
  FOREIGN KEY (opportunity_id,version) REFERENCES consumer_package_reconfirmation(opportunity_id,version),
  CHECK (outcome = 'confirmed' OR schedules = '{}'::jsonb)
);

CREATE TABLE consumer_package_acceptance (
  request_id uuid NOT NULL,
  request_revision integer NOT NULL,
  opportunity_id uuid NOT NULL,
  version integer NOT NULL,
  customer_id text NOT NULL,
  customer_generation integer NOT NULL,
  reconfirmed_version integer,
  accepted_at timestamptz NOT NULL,
  policy text GENERATED ALWAYS AS ('complete-package-fixture-v1'::text) STORED,
  PRIMARY KEY (request_id,request_revision),
  UNIQUE (request_id),
  FOREIGN KEY (request_id,customer_id) REFERENCES travel_request(id,customer_id),
  FOREIGN KEY (request_id,request_revision,opportunity_id)
    REFERENCES consumer_package_quotation(request_id,request_revision,opportunity_id),
  FOREIGN KEY (opportunity_id,version) REFERENCES consumer_package_quotation_version(opportunity_id,version),
  FOREIGN KEY (opportunity_id,reconfirmed_version)
    REFERENCES consumer_package_reconfirmation_response(opportunity_id,version),
  CHECK (reconfirmed_version IS NULL OR reconfirmed_version = version)
);

-- Exact dates and times remain in the frozen revision. Only flexible service
-- dates are added, with the frozen duration and any exact trip bounds.
CREATE FUNCTION validate_package_confirmation_dates(req uuid, rev integer, schedules jsonb, today date)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE line record;
DECLARE value jsonb;
DECLARE starts date;
DECLARE ends date;
DECLARE members integer := 0;
BEGIN
  IF jsonb_typeof(schedules) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
  FOR line IN
    SELECT l.category_id,
      coalesce(l.service_schedule #>> '{dates,mode}', r.date_mode) AS mode,
      coalesce(l.service_schedule #>> '{dates,durationDays}',r.duration::text)::integer AS days,
      r.departure_date, r.return_date
    FROM travel_request_service l JOIN travel_request_revision r USING (request_id,revision)
    WHERE (l.request_id,l.revision)=(req,rev)
  LOOP
    IF line.mode <> 'flexible' THEN CONTINUE; END IF;
    members := members + 1;
    value := schedules->line.category_id;
    IF jsonb_typeof(value) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
    IF (value - 'start' - 'end') <> '{}'::jsonb
      OR coalesce(value->>'start','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      OR coalesce(value->>'end','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RETURN false; END IF;
    starts := (value->>'start')::date;
    ends := (value->>'end')::date;
    IF starts <= today OR ends - starts IS DISTINCT FROM line.days - 1
      OR (line.departure_date IS NOT NULL AND starts < line.departure_date)
      OR (line.return_date IS NOT NULL AND ends > line.return_date)
    THEN RETURN false; END IF;
  END LOOP;
  RETURN members = (SELECT count(*) FROM jsonb_object_keys(schedules));
EXCEPTION WHEN datetime_field_overflow OR invalid_datetime_format THEN
  RETURN false;
END
$$;
REVOKE EXECUTE ON FUNCTION validate_package_confirmation_dates(uuid,integer,jsonb,date) FROM PUBLIC;

-- The application additionally checks exact geographic/capability matching
-- under its existing locks. This guard protects exact binding and the persisted
-- commercial state, including when using the column-scoped database role.
CREATE FUNCTION guard_package_decision() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE h public.consumer_package_quotation;
DECLARE v public.consumer_package_quotation_version;
DECLARE response public.consumer_package_reconfirmation_response;
DECLARE owner_id text;
DECLARE authorized_customer_generation integer;
DECLARE closing timestamptz;
DECLARE decided_at timestamptz;
DECLARE conditional boolean;
BEGIN
  IF TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND TG_TABLE_NAME <> 'consumer_package_selection') THEN
    RAISE EXCEPTION 'Package decision history is immutable' USING ERRCODE = '23514';
  END IF;
  IF right(current_database(),5) <> '_test' THEN
    RAISE EXCEPTION 'Package decisions require an isolated test database' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO STRICT h FROM public.consumer_package_quotation WHERE opportunity_id=NEW.opportunity_id;
  PERFORM 1 FROM public.organization WHERE id=h.organization_id AND status='active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Package authority is unavailable' USING ERRCODE = '23514'; END IF;
  SELECT customer_id INTO owner_id FROM public.travel_request
    WHERE (id,revision,status)=(h.request_id,h.request_revision,'submitted') FOR UPDATE;
  IF NOT FOUND OR EXISTS (SELECT 1 FROM public.consumer_package_acceptance WHERE request_id=h.request_id) THEN
    RAISE EXCEPTION 'The package scope is closed' USING ERRCODE = '23514';
  END IF;
  SELECT decision_auth_generation INTO authorized_customer_generation FROM public."user"
    WHERE id=owner_id AND status='active' AND "emailVerified" FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Package owner authorization is unavailable' USING ERRCODE = '23514'; END IF;
  SELECT least(g.expires_at,c.expires_at,j.deadline,
    (SELECT min(public.consumer_line_deadline(q.updated_at,r.departure_date,l.service_schedule))
     FROM public.travel_request_service l WHERE (l.request_id,l.revision)=(q.id,q.revision)))
    INTO closing
    FROM public.supplier_opportunity g
    JOIN public.travel_opportunity_consent c
      ON (c.request_id,c.revision,c.policy_version)=(g.request_id,g.revision,g.policy_version)
    JOIN public.geographic_match_job j ON j.id=g.match_job_id
    JOIN public.travel_request q ON q.id=g.request_id
    JOIN public.travel_request_revision r ON (r.request_id,r.revision)=(q.id,q.revision)
    JOIN public.supplier_profile p ON p.organization_id=g.organization_id
    JOIN public.supplier_application a ON (a.id,a.organization_id)=(g.application_id,g.organization_id)
    JOIN public.consumer_package_provider k ON (k.organization_id,k.application_id,k.application_revision)=
      (g.organization_id,g.application_id,g.application_revision)
    WHERE g.id=h.opportunity_id AND c.granted_by=owner_id AND g.customer_auth_generation=authorized_customer_generation
      AND g.revoked_at IS NULL AND c.withdrawn_at IS NULL AND k.revoked_at IS NULL
      AND p.updated_at<=g.created_at AND a.status='approved' AND a.revision=g.application_revision
    FOR SHARE OF g,c,p,a,k;
  IF closing IS NULL OR NOT EXISTS (SELECT 1 FROM public.live_geographic_grant WHERE id=h.opportunity_id) THEN
    RAISE EXCEPTION 'Package authority is unavailable' USING ERRCODE = '23514';
  END IF;
  PERFORM 1 FROM public.consumer_package_quotation WHERE opportunity_id=h.opportunity_id FOR SHARE;
  SELECT * INTO STRICT v FROM public.consumer_package_quotation_version
    WHERE opportunity_id=h.opportunity_id ORDER BY version DESC LIMIT 1;
  IF v.version <> NEW.version OR EXISTS (SELECT 1 FROM public.consumer_package_quotation_withdrawal
    WHERE (opportunity_id,version)=(v.opportunity_id,v.version)) THEN
    RAISE EXCEPTION 'The package offer changed' USING ERRCODE = '23514';
  END IF;
  PERFORM 1 FROM public."user" u JOIN public.organization_membership m ON (m.organization_id,m.user_id)=(h.organization_id,u.id)
    WHERE u.id=v.submitted_by AND u.status='active' AND u."emailVerified" AND m.status='active' AND m.role IN ('owner','admin')
      AND (u.decision_auth_generation,m.decision_auth_generation)=(v.submission_auth_generation,v.submission_membership_generation)
    FOR SHARE OF u,m;
  IF NOT FOUND THEN RAISE EXCEPTION 'Package quotation authority is unavailable' USING ERRCODE = '23514'; END IF;

  -- A scope must still have active branch rows for every frozen service.
  PERFORM 1 FROM public.supplier_opportunity g
    JOIN public.supplier_operating_location b ON b.id=g.operating_location_id
    JOIN public.geographic_place p ON (p.place_key,p.revision)=(b.place_key,b.place_revision)
    JOIN public.supplier_operating_scope s ON s.location_id=b.id
    JOIN public.travel_request_service l ON (l.request_id,l.revision,l.category_id)=(h.request_id,h.request_revision,s.category_id)
    WHERE g.id=h.opportunity_id AND b.revoked_at IS NULL AND p.retired_at IS NULL AND s.revoked_at IS NULL
    ORDER BY s.category_id FOR SHARE OF b,p,s;
  IF (SELECT count(*) FROM public.supplier_operating_scope s JOIN public.supplier_opportunity g ON g.operating_location_id=s.location_id
      JOIN public.travel_request_service l ON (l.request_id,l.revision,l.category_id)=(h.request_id,h.request_revision,s.category_id)
      WHERE g.id=h.opportunity_id AND s.revoked_at IS NULL)
    <> (SELECT count(*) FROM public.travel_request_service WHERE (request_id,revision)=(h.request_id,h.request_revision))
    OR NOT EXISTS (SELECT 1 FROM public.live_geographic_grant WHERE id=h.opportunity_id) THEN
    RAISE EXCEPTION 'Package branch is unavailable' USING ERRCODE = '23514';
  END IF;
  conditional := EXISTS (SELECT 1 FROM jsonb_each_text(v.availability) field WHERE field.value='conditional');
  IF TG_TABLE_NAME = 'consumer_package_reconfirmation_response' THEN
    SELECT u.decision_auth_generation,m.decision_auth_generation INTO NEW.actor_generation,NEW.membership_generation
      FROM public."user" u JOIN public.organization_membership m ON (m.organization_id,m.user_id)=(h.organization_id,u.id)
      WHERE u.id=NEW.actor_id AND u.status='active' AND u."emailVerified" AND m.status='active' AND m.role IN ('owner','admin')
      FOR SHARE OF u,m;
    IF NOT FOUND THEN RAISE EXCEPTION 'Package responder authority is unavailable' USING ERRCODE = '23514'; END IF;
  ELSE
    IF (NEW.request_id,NEW.request_revision,NEW.customer_id) IS DISTINCT FROM (h.request_id,h.request_revision,owner_id) THEN
      RAISE EXCEPTION 'Package decision must match the owner and exact scope' USING ERRCODE = '23514';
    END IF;
    IF TG_OP = 'UPDATE' AND (OLD.request_id,OLD.request_revision,OLD.customer_id)
      IS DISTINCT FROM (NEW.request_id,NEW.request_revision,NEW.customer_id) THEN
      RAISE EXCEPTION 'Selection scope is immutable' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF TG_TABLE_NAME IN ('consumer_package_reconfirmation','consumer_package_acceptance') AND NOT EXISTS (
    SELECT 1 FROM public.consumer_package_selection s WHERE
    (s.request_id,s.request_revision,s.opportunity_id,s.version)=(h.request_id,h.request_revision,v.opportunity_id,v.version)
  ) THEN RAISE EXCEPTION 'Select this exact package offer first' USING ERRCODE = '23514'; END IF;

  IF TG_TABLE_NAME = 'consumer_package_acceptance' THEN
    IF EXISTS (SELECT 1 FROM public.consumer_offer_choice c WHERE (c.request_id,c.request_revision)=(h.request_id,h.request_revision)
        AND (c.closed_at IS NULL OR EXISTS (SELECT 1 FROM public.consumer_offer_acceptance a WHERE a.choice_id=c.id))) THEN
      RAISE EXCEPTION 'The package overlaps an independent claim' USING ERRCODE = '23514';
    END IF;
    IF conditional THEN
      SELECT r.* INTO response FROM public.consumer_package_reconfirmation_response r
        JOIN public."user" u ON u.id=r.actor_id
        JOIN public.organization_membership m ON (m.organization_id,m.user_id)=(h.organization_id,u.id)
        WHERE (r.opportunity_id,r.version)=(v.opportunity_id,v.version) AND r.outcome='confirmed'
          AND u.status='active' AND u."emailVerified" AND m.status='active' AND m.role IN ('owner','admin')
          AND (u.decision_auth_generation,m.decision_auth_generation)=(r.actor_generation,r.membership_generation)
        FOR SHARE OF u,m;
      IF NOT FOUND THEN RAISE EXCEPTION 'Current package reconfirmation is required' USING ERRCODE = '23514'; END IF;
      closing := least(closing,response.valid_until);
      NEW.reconfirmed_version := response.version;
    END IF;
    NEW.customer_generation := authorized_customer_generation;
  END IF;

  decided_at := clock_timestamp();
  closing := least(closing,v.valid_until);
  IF closing <= decided_at THEN RAISE EXCEPTION 'The package offer expired' USING ERRCODE = '23514'; END IF;
  IF TG_TABLE_NAME = 'consumer_package_reconfirmation' THEN
    IF NOT conditional THEN RAISE EXCEPTION 'This package is already confirmed' USING ERRCODE = '23514'; END IF;
    NEW.requested_at := decided_at;
  ELSIF TG_TABLE_NAME = 'consumer_package_reconfirmation_response' THEN
    IF NEW.outcome='confirmed' THEN
      IF NOT public.validate_package_confirmation_dates(
        h.request_id,h.request_revision,NEW.schedules,(decided_at AT TIME ZONE 'Asia/Kathmandu')::date
      ) THEN RAISE EXCEPTION 'Use future service dates matching the requested duration and itinerary' USING ERRCODE = '23514'; END IF;
      closing := least(closing,(SELECT min((date_range.value->>'start')::date::timestamp AT TIME ZONE 'Asia/Kathmandu')
        FROM jsonb_each(NEW.schedules) date_range));
    END IF;
    NEW.responded_at := decided_at;
    NEW.valid_until := closing;
  ELSIF TG_TABLE_NAME = 'consumer_package_acceptance' THEN
    IF conditional AND NOT public.validate_package_confirmation_dates(
      h.request_id,h.request_revision,response.schedules,(decided_at AT TIME ZONE 'Asia/Kathmandu')::date
    ) THEN RAISE EXCEPTION 'The reconfirmed service dates are unavailable' USING ERRCODE = '23514'; END IF;
    NEW.accepted_at := decided_at;
  END IF;
  RETURN NEW;
END
$$;
REVOKE EXECUTE ON FUNCTION guard_package_decision() FROM PUBLIC;
CREATE TRIGGER package_selection_guard BEFORE INSERT OR UPDATE OR DELETE ON consumer_package_selection
  FOR EACH ROW EXECUTE FUNCTION guard_package_decision();
CREATE TRIGGER package_reconfirmation_guard BEFORE INSERT OR UPDATE OR DELETE ON consumer_package_reconfirmation
  FOR EACH ROW EXECUTE FUNCTION guard_package_decision();
CREATE TRIGGER package_reconfirmation_response_guard BEFORE INSERT OR UPDATE OR DELETE ON consumer_package_reconfirmation_response
  FOR EACH ROW EXECUTE FUNCTION guard_package_decision();
CREATE TRIGGER package_acceptance_guard BEFORE INSERT OR UPDATE OR DELETE ON consumer_package_acceptance
  FOR EACH ROW EXECUTE FUNCTION guard_package_decision();

CREATE FUNCTION record_package_decision() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE event text;
DECLARE actor text;
DECLARE tenant uuid;
BEGIN
  CASE TG_TABLE_NAME
    WHEN 'consumer_package_selection' THEN event := 'selected'; actor := NEW.customer_id;
    WHEN 'consumer_package_reconfirmation' THEN event := 'availability_requested'; actor := NEW.customer_id;
    WHEN 'consumer_package_reconfirmation_response' THEN event := NEW.outcome; actor := NEW.actor_id;
    WHEN 'consumer_package_acceptance' THEN event := 'accepted'; actor := NEW.customer_id;
  END CASE;
  SELECT organization_id INTO STRICT tenant FROM consumer_package_quotation WHERE opportunity_id=NEW.opportunity_id;
  INSERT INTO audit_event(actor_id,action,resource_type,resource_id,organization_id,metadata)
    VALUES (actor,'package_decision.' || event,'package_decision',NEW.opportunity_id::text,tenant,jsonb_build_object('version',NEW.version));
  RETURN NEW;
END
$$;
REVOKE EXECUTE ON FUNCTION record_package_decision() FROM PUBLIC;
CREATE TRIGGER package_selection_audit AFTER INSERT OR UPDATE ON consumer_package_selection FOR EACH ROW EXECUTE FUNCTION record_package_decision();
CREATE TRIGGER package_reconfirmation_audit AFTER INSERT ON consumer_package_reconfirmation FOR EACH ROW EXECUTE FUNCTION record_package_decision();
CREATE TRIGGER package_reconfirmation_response_audit AFTER INSERT ON consumer_package_reconfirmation_response FOR EACH ROW EXECUTE FUNCTION record_package_decision();
CREATE TRIGGER package_acceptance_audit AFTER INSERT ON consumer_package_acceptance FOR EACH ROW EXECUTE FUNCTION record_package_decision();
CREATE VIEW package_decision_audit AS SELECT resource_id, action, occurred_at, metadata->>'version' AS version
  FROM audit_event WHERE resource_type='package_decision';

CREATE FUNCTION guard_package_award_boundary() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_TABLE_NAME = 'travel_request' THEN
    IF (OLD.revision,OLD.status) IS DISTINCT FROM (NEW.revision,NEW.status)
      AND EXISTS (SELECT 1 FROM consumer_package_acceptance WHERE request_id=OLD.id) THEN
      RAISE EXCEPTION 'An accepted package protects this request from revision or cancellation' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'consumer_offer_choice' THEN
    PERFORM 1 FROM travel_request WHERE id=NEW.request_id FOR SHARE;
    IF EXISTS (SELECT 1 FROM consumer_package_scope WHERE (request_id,revision)=(NEW.request_id,NEW.request_revision)) THEN
      RAISE EXCEPTION 'Package services cannot have independent choices' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'consumer_offer_acceptance' THEN
    PERFORM 1 FROM travel_request q JOIN consumer_offer_choice c ON c.request_id=q.id WHERE c.id=NEW.choice_id FOR SHARE OF q;
    IF EXISTS (SELECT 1 FROM consumer_offer_choice c JOIN consumer_package_scope s
      ON (s.request_id,s.revision)=(c.request_id,c.request_revision) WHERE c.id=NEW.choice_id) THEN
      RAISE EXCEPTION 'Package services cannot have independent acceptances' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF EXISTS (SELECT 1 FROM consumer_package_quotation h JOIN consumer_package_acceptance a USING (request_id,request_revision)
      WHERE h.opportunity_id=NEW.opportunity_id) THEN
      RAISE EXCEPTION 'Awarded package quotations are closed' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
REVOKE EXECUTE ON FUNCTION guard_package_award_boundary() FROM PUBLIC;
CREATE TRIGGER package_award_request_boundary BEFORE UPDATE OF revision,status ON travel_request
  FOR EACH ROW EXECUTE FUNCTION guard_package_award_boundary();
CREATE TRIGGER package_award_choice_boundary BEFORE INSERT ON consumer_offer_choice
  FOR EACH ROW EXECUTE FUNCTION guard_package_award_boundary();
CREATE TRIGGER package_award_independent_boundary BEFORE INSERT ON consumer_offer_acceptance
  FOR EACH ROW EXECUTE FUNCTION guard_package_award_boundary();
-- Run after the version/withdrawal guard has locked the header.
CREATE TRIGGER package_award_version_boundary BEFORE INSERT ON consumer_package_quotation_version
  FOR EACH ROW EXECUTE FUNCTION guard_package_award_boundary();
CREATE TRIGGER package_award_withdrawal_boundary BEFORE INSERT ON consumer_package_quotation_withdrawal
  FOR EACH ROW EXECUTE FUNCTION guard_package_award_boundary();

-- Down Migration
-- Forward-only.
