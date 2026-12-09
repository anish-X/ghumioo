-- Up Migration
ALTER TABLE supplier_opportunity ADD UNIQUE (id, organization_id, request_id, revision, policy_version);

CREATE TABLE consumer_package_quotation (
  opportunity_id uuid PRIMARY KEY,
  organization_id uuid NOT NULL,
  request_id uuid NOT NULL,
  request_revision integer NOT NULL,
  policy_version text GENERATED ALWAYS AS ('travel-opportunity-package-v1'::text) STORED,
  public_reference uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  created_by text NOT NULL REFERENCES "user"(id),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  edit_version integer NOT NULL DEFAULT 1 CHECK (edit_version > 0),
  draft jsonb CHECK (jsonb_typeof(draft) = 'object' AND octet_length(draft::text) <= 4096),
  review jsonb CHECK (jsonb_typeof(review) = 'object' AND octet_length(review::text) <= 4096),
  review_expires_at timestamptz,
  FOREIGN KEY (opportunity_id,organization_id,request_id,request_revision,policy_version)
    REFERENCES supplier_opportunity(id,organization_id,request_id,revision,policy_version),
  FOREIGN KEY (request_id,request_revision) REFERENCES consumer_package_scope(request_id,revision),
  CHECK ((review IS NULL) = (review_expires_at IS NULL) AND (review IS NULL OR draft IS NOT NULL))
);
CREATE INDEX consumer_package_quotation_request ON consumer_package_quotation(request_id,request_revision);
CREATE INDEX consumer_package_quotation_organization ON consumer_package_quotation(organization_id);

-- The only publishable payload is this structured version. Internal source
-- fields and the immutable public reference are projected separately.
CREATE TABLE consumer_package_quotation_version (
  opportunity_id uuid NOT NULL REFERENCES consumer_package_quotation(opportunity_id),
  version integer NOT NULL CHECK (version BETWEEN 1 AND 20),
  source_edit_version integer NOT NULL CHECK (source_edit_version > 0),
  currency text NOT NULL CHECK (currency = 'NPR'),
  total_minor bigint NOT NULL CHECK (total_minor BETWEEN 1 AND 100000000000),
  availability jsonb NOT NULL CHECK (jsonb_typeof(availability) = 'object' AND octet_length(availability::text) <= 1024),
  allocations jsonb CHECK (jsonb_typeof(allocations) = 'object' AND octet_length(allocations::text) <= 1024),
  submitted_by text NOT NULL REFERENCES "user"(id),
  submission_auth_generation integer NOT NULL CHECK (submission_auth_generation >= 0),
  submission_membership_generation integer NOT NULL CHECK (submission_membership_generation >= 0),
  published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  valid_until timestamptz NOT NULL,
  PRIMARY KEY (opportunity_id,version),
  UNIQUE (opportunity_id,source_edit_version),
  CHECK (valid_until > published_at)
);

CREATE TABLE consumer_package_quotation_withdrawal (
  opportunity_id uuid NOT NULL,
  version integer NOT NULL,
  withdrawn_by text NOT NULL REFERENCES "user"(id),
  withdrawn_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (opportunity_id,version),
  FOREIGN KEY (opportunity_id,version) REFERENCES consumer_package_quotation_version(opportunity_id,version)
);

CREATE FUNCTION guard_consumer_package_quotation_header() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF right(current_database(),5) <> '_test' THEN
    RAISE EXCEPTION 'Package quotations require an isolated test database' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Package quotation headers are retained' USING ERRCODE = '23514';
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
CREATE TRIGGER guard_package_quotation_header BEFORE INSERT OR UPDATE OR DELETE ON consumer_package_quotation
  FOR EACH ROW EXECUTE FUNCTION guard_consumer_package_quotation_header();

CREATE FUNCTION guard_consumer_package_quotation_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE header consumer_package_quotation;
DECLARE next_version integer;
DECLARE members integer;
DECLARE deadline timestamptz;
DECLARE allocation_total numeric;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Package quotation versions and withdrawals are append-only' USING ERRCODE = '23514';
  END IF;
  IF right(current_database(),5) <> '_test' THEN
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
CREATE TRIGGER guard_package_quotation_version BEFORE INSERT OR UPDATE OR DELETE ON consumer_package_quotation_version
  FOR EACH ROW EXECUTE FUNCTION guard_consumer_package_quotation_version();
CREATE TRIGGER guard_package_quotation_withdrawal BEFORE INSERT OR UPDATE OR DELETE ON consumer_package_quotation_withdrawal
  FOR EACH ROW EXECUTE FUNCTION guard_consumer_package_quotation_version();

-- Down Migration
-- Forward-only.
