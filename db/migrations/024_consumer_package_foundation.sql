-- Up Migration
ALTER TABLE travel_opportunity_consent DROP CONSTRAINT travel_opportunity_consent_policy_version_check;
ALTER TABLE travel_opportunity_consent ADD CHECK (policy_version IN (
  'travel-opportunity-test-v1', 'travel-opportunity-service-v2', 'travel-opportunity-package-v1'
));

-- The exact revision's existing lines are the members. The Tour line also
-- gives this scope a stable key in the existing job and grant relationships.
CREATE TABLE consumer_package_scope (
  request_id uuid NOT NULL,
  revision integer NOT NULL,
  tour_line_id uuid NOT NULL UNIQUE,
  category_id text GENERATED ALWAYS AS ('tours-experiences'::text) STORED,
  consent_policy text GENERATED ALWAYS AS ('travel-opportunity-package-v1'::text) STORED,
  PRIMARY KEY (request_id, revision),
  FOREIGN KEY (tour_line_id,request_id,revision,category_id) REFERENCES travel_request_service(line_id,request_id,revision,category_id),
  FOREIGN KEY (request_id,revision,consent_policy) REFERENCES travel_opportunity_consent(request_id,revision,policy_version)
);

CREATE FUNCTION create_consumer_package_scope() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE tour uuid;
BEGIN
  IF current_database() <> 'ghumioo_demo' AND right(current_database(),5) <> '_test' THEN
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
  INSERT INTO public.consumer_package_scope(request_id,revision,tour_line_id) VALUES (NEW.request_id,NEW.revision,tour);
  RETURN NEW;
END
$$;
REVOKE EXECUTE ON FUNCTION create_consumer_package_scope() FROM PUBLIC;
CREATE TRIGGER consumer_package_consent AFTER INSERT ON travel_opportunity_consent
  FOR EACH ROW WHEN (NEW.policy_version = 'travel-opportunity-package-v1') EXECUTE FUNCTION create_consumer_package_scope();

CREATE FUNCTION preserve_consumer_package_scope() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Package scope is immutable' USING ERRCODE = '23514';
END
$$;
REVOKE EXECUTE ON FUNCTION preserve_consumer_package_scope() FROM PUBLIC;
CREATE TRIGGER preserve_package_scope BEFORE UPDATE OR DELETE ON consumer_package_scope
  FOR EACH ROW EXECUTE FUNCTION preserve_consumer_package_scope();

CREATE FUNCTION freeze_consumer_package_revision() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE affected_request uuid;
DECLARE affected_revision integer;
BEGIN
  affected_request := CASE WHEN TG_OP = 'DELETE' THEN OLD.request_id ELSE NEW.request_id END;
  affected_revision := CASE WHEN TG_OP = 'DELETE' THEN OLD.revision ELSE NEW.revision END;
  PERFORM 1 FROM travel_request WHERE id = affected_request FOR UPDATE;
  IF EXISTS (SELECT 1 FROM consumer_package_scope WHERE (request_id,revision) = (affected_request,affected_revision)) THEN
    RAISE EXCEPTION 'Package revision and members are immutable' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' AND (OLD.request_id,OLD.revision) IS DISTINCT FROM (affected_request,affected_revision) THEN
    RAISE EXCEPTION 'Request revision keys are immutable' USING ERRCODE = '23514';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END
$$;
REVOKE EXECUTE ON FUNCTION freeze_consumer_package_revision() FROM PUBLIC;
CREATE TRIGGER freeze_package_lines BEFORE INSERT OR UPDATE OR DELETE ON travel_request_service
  FOR EACH ROW EXECUTE FUNCTION freeze_consumer_package_revision();
CREATE TRIGGER freeze_package_trip BEFORE UPDATE OR DELETE ON travel_request_revision
  FOR EACH ROW EXECUTE FUNCTION freeze_consumer_package_revision();
CREATE TRIGGER freeze_package_stops BEFORE INSERT OR UPDATE OR DELETE ON travel_request_stop
  FOR EACH ROW EXECUTE FUNCTION freeze_consumer_package_revision();

-- A separate review authorizes responsibility for the listed categories.
-- Ordinary service approvals, inventory ownership and procurement roles do not confer it.
CREATE TABLE consumer_package_provider (
  organization_id uuid NOT NULL REFERENCES supplier_profile(organization_id),
  application_id uuid NOT NULL,
  application_revision integer NOT NULL,
  categories text[] NOT NULL CHECK (
    'tours-experiences' = ANY(categories) AND array_position(categories,NULL) IS NULL
    AND categories <@ ARRAY['hotels-stays','transport','bus-rentals','tours-experiences']
    AND cardinality(categories) BETWEEN 1 AND 4
  ),
  approved_by text NOT NULL REFERENCES "user"(id),
  approved_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  revoked_at timestamptz CHECK (revoked_at >= approved_at),
  PRIMARY KEY (organization_id,application_id,application_revision),
  FOREIGN KEY (application_id,application_revision) REFERENCES supplier_application_revision(application_id,revision)
);

CREATE FUNCTION govern_consumer_package_provider() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Serialize capability changes with matching and provider reads. The runtime is read-only here.
  PERFORM 1 FROM organization WHERE id = NEW.organization_id FOR UPDATE;
  IF TG_OP = 'UPDATE' THEN
    IF (to_jsonb(NEW) - 'revoked_at') <> (to_jsonb(OLD) - 'revoked_at') OR OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL THEN
      RAISE EXCEPTION 'Only one-way revocation is allowed' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM geographic_fixture_operator o JOIN "user" u ON u.id=o.user_id
    WHERE o.user_id=NEW.approved_by AND u.status='active' AND u."emailVerified" AND o.auth_generation=u.decision_auth_generation)
    OR EXISTS (SELECT 1 FROM organization_membership m WHERE (m.organization_id,m.user_id)=(NEW.organization_id,NEW.approved_by))
    OR NOT EXISTS (SELECT 1 FROM supplier_application a JOIN supplier_application_event e
      ON (a.id,a.version)=(e.application_id,e.version) AND e.action='approve'
      WHERE (a.id,a.organization_id,e.revision)=(NEW.application_id,NEW.organization_id,NEW.application_revision) AND a.status='approved')
    OR EXISTS (SELECT 1 FROM unnest(NEW.categories) cat WHERE NOT EXISTS (SELECT 1 FROM supplier_application_scope s
      WHERE (s.application_id,s.revision,s.kind,s.value)=(NEW.application_id,NEW.application_revision,'category',cat))) THEN
    RAISE EXCEPTION 'Package approval requires an authorized reviewer and approved category scope' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
REVOKE EXECUTE ON FUNCTION govern_consumer_package_provider() FROM PUBLIC;
CREATE TRIGGER govern_package_provider BEFORE INSERT OR UPDATE ON consumer_package_provider
  FOR EACH ROW EXECUTE FUNCTION govern_consumer_package_provider();

ALTER TABLE geographic_match_job DROP CONSTRAINT geographic_match_job_check1;
ALTER TABLE geographic_match_job ADD CONSTRAINT geographic_match_job_policy_pair CHECK (
  (policy, consent_policy) IN (
    ('origin-50000-wgs84-fixture-v1','travel-opportunity-test-v1'),
    ('service-50000-wgs84-fixture-v2','travel-opportunity-service-v2'),
    ('package-50000-wgs84-fixture-v1','travel-opportunity-package-v1')
  ) AND (consent_policy <> 'travel-opportunity-package-v1' OR category_id = 'tours-experiences')
);
ALTER TABLE supplier_opportunity ADD CONSTRAINT package_opportunity_shape CHECK (
  policy_version <> 'travel-opportunity-package-v1' OR
  (issuer = 'geographic_worker' AND category_id = 'tours-experiences' AND match_anchor = 'service'
    AND projection = '{"kind":"package"}'::jsonb)
);

-- Consent is unique per revision. Its version plus these guards prevents
-- independent jobs/grants and legacy single-line quotations for a package.
CREATE FUNCTION guard_consumer_package_writes() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'supplier_quotation' THEN
    IF EXISTS (SELECT 1 FROM supplier_opportunity WHERE id=NEW.opportunity_id AND policy_version='travel-opportunity-package-v1') THEN
      RAISE EXCEPTION 'A package cannot receive a single-service quotation' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'geographic_match_job' THEN
    IF NEW.consent_policy = 'travel-opportunity-package-v1' AND NOT EXISTS (
      SELECT 1 FROM consumer_package_scope WHERE (request_id,revision,tour_line_id)=(NEW.request_id,NEW.request_revision,NEW.service_line_id)
    ) THEN
      RAISE EXCEPTION 'Package job must reference the exact Tour scope' USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.policy_version = 'travel-opportunity-package-v1' AND NOT EXISTS (
    SELECT 1 FROM geographic_match_job j JOIN consumer_package_scope s ON (s.request_id,s.revision)=(j.request_id,j.request_revision)
    JOIN consumer_package_provider p ON (p.organization_id,p.application_id,p.application_revision)
      =(NEW.organization_id,NEW.application_id,NEW.application_revision)
    WHERE j.id=NEW.match_job_id AND j.mode='automatic' AND j.consent_policy=NEW.policy_version AND p.revoked_at IS NULL
      AND p.approved_at <= j.cohort_at AND NOT EXISTS (SELECT 1 FROM travel_request_service l
        WHERE (l.request_id,l.revision)=(s.request_id,s.revision) AND NOT (l.category_id=ANY(p.categories)))
  ) THEN
    RAISE EXCEPTION 'Package grant requires the exact job and complete provider approval' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
REVOKE EXECUTE ON FUNCTION guard_consumer_package_writes() FROM PUBLIC;
CREATE TRIGGER package_job_scope BEFORE INSERT ON geographic_match_job FOR EACH ROW EXECUTE FUNCTION guard_consumer_package_writes();
CREATE TRIGGER package_grant_scope BEFORE INSERT ON supplier_opportunity FOR EACH ROW EXECUTE FUNCTION guard_consumer_package_writes();
CREATE TRIGGER package_quotation_boundary BEFORE INSERT ON supplier_quotation FOR EACH ROW EXECUTE FUNCTION guard_consumer_package_writes();

-- Down Migration
-- Forward-only.
