-- Up Migration
CREATE TABLE geographic_reference_import (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_name text NOT NULL CHECK (char_length(source_name) BETWEEN 1 AND 120),
  source_url text NOT NULL CHECK (char_length(source_url) BETWEEN 1 AND 500),
  dataset_version text NOT NULL CHECK (char_length(dataset_version) BETWEEN 1 AND 120),
  retrieved_at timestamptz NOT NULL,
  license text NOT NULL CHECK (char_length(license) BETWEEN 1 AND 160),
  attribution text NOT NULL CHECK (char_length(attribution) BETWEEN 1 AND 500),
  checksum_sha256 text NOT NULL CHECK (checksum_sha256 ~ '^[0-9a-f]{64}$'),
  crs text NOT NULL CHECK (char_length(crs) BETWEEN 1 AND 80),
  coverage_notes text NOT NULL DEFAULT '' CHECK (char_length(coverage_notes) <= 1000),
  record_count integer NOT NULL DEFAULT 0 CHECK (record_count >= 0),
  imported_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (source_name, checksum_sha256)
);

CREATE TABLE geographic_admin_boundary (
  district_key text PRIMARY KEY CHECK (district_key ~ '^[a-z][a-z0-9-]{1,70}$'),
  district_name text NOT NULL CHECK (char_length(district_name) BETWEEN 1 AND 100),
  province_name text NOT NULL CHECK (char_length(province_name) BETWEEN 1 AND 100),
  state_code integer NOT NULL CHECK (state_code BETWEEN 1 AND 7),
  min_lat double precision NOT NULL CHECK (min_lat BETWEEN 26 AND 31),
  max_lat double precision NOT NULL CHECK (max_lat BETWEEN 26 AND 31 AND max_lat >= min_lat),
  min_lon double precision NOT NULL CHECK (min_lon BETWEEN 80 AND 89),
  max_lon double precision NOT NULL CHECK (max_lon BETWEEN 80 AND 89 AND max_lon >= min_lon),
  geometry jsonb NOT NULL CHECK (jsonb_typeof(geometry) = 'object'),
  import_id uuid NOT NULL REFERENCES geographic_reference_import(id),
  imported_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE geographic_place
  ALTER COLUMN precision_metres DROP NOT NULL,
  DROP CONSTRAINT geographic_place_provenance_check,
  DROP CONSTRAINT geographic_place_precision_metres_check,
  ADD COLUMN admin_level text NOT NULL DEFAULT 'locality'
    CHECK (admin_level IN ('province', 'district', 'municipality', 'locality', 'area', 'park', 'reserve')),
  ADD COLUMN municipality text,
  ADD COLUMN parent_place_key text,
  ADD COLUMN nepali_name text,
  ADD COLUMN aliases text[] NOT NULL DEFAULT '{}',
  ADD COLUMN external_source text,
  ADD COLUMN external_id text,
  ADD COLUMN import_id uuid REFERENCES geographic_reference_import(id),
  ADD COLUMN verification_status text NOT NULL DEFAULT 'verified'
    CHECK (verification_status IN ('imported', 'under_review', 'verified', 'rejected', 'retired')),
  ADD COLUMN is_broad_centroid boolean NOT NULL DEFAULT false,
  ADD COLUMN reviewed_by text REFERENCES "user"(id),
  ADD COLUMN review_notes text NOT NULL DEFAULT '' CHECK (char_length(review_notes) <= 1000),
  ADD CONSTRAINT geographic_place_provenance_v2_check CHECK (
    provenance IN (
      'reviewed-synthetic-fixture',
      'geonames-cc-by-4',
      'oknp-localboundaries-cc-by-4',
      'operator-verified-nepal-reference'
    )
  ),
  ADD CONSTRAINT geographic_place_precision_v2_check CHECK (
    precision_metres IS NULL OR (precision_metres > 0 AND precision_metres <= 50000)
  ),
  ADD CONSTRAINT geographic_place_matching_eligibility_check CHECK (
    verified_at IS NULL OR (
      verification_status = 'verified'
      AND NOT is_broad_centroid
      AND precision_metres IS NOT NULL
      AND precision_metres > 0
      AND precision_metres <= 1000
    )
  );

CREATE INDEX geographic_place_lookup_idx ON geographic_place (lower(locality), place_key)
  WHERE retired_at IS NULL;
CREATE UNIQUE INDEX geographic_place_external_ref_idx
  ON geographic_place (external_source, external_id, revision)
  WHERE external_source IS NOT NULL AND external_id IS NOT NULL;

ALTER TABLE supplier_operating_location
  ADD COLUMN branch_name text NOT NULL DEFAULT 'Operating branch' CHECK (char_length(branch_name) BETWEEN 1 AND 120),
  ADD COLUMN business_address text NOT NULL DEFAULT '' CHECK (char_length(business_address) <= 300),
  ADD COLUMN latitude double precision CHECK (latitude IS NULL OR latitude BETWEEN 26 AND 31),
  ADD COLUMN longitude double precision CHECK (longitude IS NULL OR longitude BETWEEN 80 AND 89),
  ADD COLUMN coordinate_precision_metres numeric
    CHECK (coordinate_precision_metres IS NULL OR (coordinate_precision_metres > 0 AND coordinate_precision_metres <= 1000)),
  ADD COLUMN coordinate_source text NOT NULL DEFAULT 'reference_fixture'
    CHECK (coordinate_source IN ('reference_fixture', 'manual_entry', 'map_selection', 'browser_geolocation', 'operator_adjusted')),
  ADD COLUMN location_provenance text NOT NULL DEFAULT 'reviewed-synthetic-fixture'
    CHECK (location_provenance IN ('reviewed-synthetic-fixture', 'supplier-submitted-reviewed')),
  ADD COLUMN status text
    CHECK (status IN ('draft', 'submitted', 'under_review', 'approved', 'changes_requested', 'rejected', 'revoked')),
  ADD COLUMN supporting_evidence text NOT NULL DEFAULT '' CHECK (char_length(supporting_evidence) <= 1000),
  ADD COLUMN validation_summary jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(validation_summary) = 'object'),
  ADD COLUMN submitted_by text REFERENCES "user"(id),
  ADD COLUMN submitted_at timestamptz,
  ADD COLUMN reviewed_by text REFERENCES "user"(id),
  ADD COLUMN reviewed_at timestamptz,
  ADD COLUMN review_notes text NOT NULL DEFAULT '' CHECK (char_length(review_notes) <= 1000),
  ADD COLUMN created_by text REFERENCES "user"(id),
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT clock_timestamp();

UPDATE supplier_operating_location
SET status = CASE
  WHEN revoked_at IS NOT NULL THEN 'revoked'
  WHEN approved_at IS NOT NULL THEN 'approved'
  ELSE 'draft'
END
WHERE status IS NULL;

ALTER TABLE supplier_operating_location
  ALTER COLUMN status SET NOT NULL,
  ADD CONSTRAINT supplier_operating_location_coords_pair_check CHECK ((latitude IS NULL) = (longitude IS NULL)),
  ADD CONSTRAINT supplier_operating_location_real_coords_check CHECK (
    location_provenance = 'reviewed-synthetic-fixture' OR (latitude IS NOT NULL AND longitude IS NOT NULL)
  ),
  ADD CONSTRAINT supplier_operating_location_approved_status_check CHECK (
    approved_at IS NULL OR status IN ('approved', 'revoked')
  ),
  ADD CONSTRAINT supplier_operating_location_revoked_status_check CHECK (
    revoked_at IS NULL OR status = 'revoked'
  ),
  ADD CONSTRAINT supplier_operating_location_status_approved_at_check CHECK (
    status <> 'approved' OR approved_at IS NOT NULL
  );

CREATE UNIQUE INDEX one_open_branch_revision ON supplier_operating_location (branch_id)
  WHERE status IN ('draft', 'submitted', 'under_review', 'changes_requested');

CREATE FUNCTION enforce_supplier_operating_location_state() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  place_prov text;
BEGIN
  SELECT provenance INTO place_prov
    FROM public.geographic_place
   WHERE place_key = NEW.place_key AND revision = NEW.place_revision;
  IF place_prov IS NOT NULL AND (place_prov = 'reviewed-synthetic-fixture') <> (NEW.location_provenance = 'reviewed-synthetic-fixture') THEN
    RAISE EXCEPTION 'Synthetic and real-world geographic provenance cannot be mixed' USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status IS NULL THEN
      NEW.status := CASE
        WHEN NEW.revoked_at IS NOT NULL THEN 'revoked'
        WHEN NEW.approved_at IS NOT NULL THEN 'approved'
        ELSE 'draft'
      END;
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.revoked_at IS NOT NULL THEN
    IF (NEW.id, NEW.branch_id, NEW.revision, NEW.organization_id, NEW.place_key, NEW.place_revision,
        NEW.branch_name, NEW.business_address, NEW.latitude, NEW.longitude, NEW.coordinate_precision_metres,
        NEW.coordinate_source, NEW.location_provenance, NEW.status, NEW.supporting_evidence,
        NEW.approved_at, NEW.revoked_at, NEW.reviewed_by, NEW.reviewed_at, NEW.review_notes)
       IS NOT DISTINCT FROM
       (OLD.id, OLD.branch_id, OLD.revision, OLD.organization_id, OLD.place_key, OLD.place_revision,
        OLD.branch_name, OLD.business_address, OLD.latitude, OLD.longitude, OLD.coordinate_precision_metres,
        OLD.coordinate_source, OLD.location_provenance, OLD.status, OLD.supporting_evidence,
        OLD.approved_at, OLD.revoked_at, OLD.reviewed_by, OLD.reviewed_at, OLD.review_notes) THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'Revoked operating location is immutable' USING ERRCODE = '42501';
  END IF;

  IF (NEW.id, NEW.branch_id, NEW.revision, NEW.organization_id, NEW.location_provenance)
     IS DISTINCT FROM
     (OLD.id, OLD.branch_id, OLD.revision, OLD.organization_id, OLD.location_provenance) THEN
    RAISE EXCEPTION 'Operating location identity is immutable' USING ERRCODE = '42501';
  END IF;

  IF NEW.revoked_at IS NOT NULL AND OLD.revoked_at IS NULL THEN
    NEW.status := 'revoked';
  END IF;

  IF OLD.approved_at IS NOT NULL THEN
    IF (NEW.place_key, NEW.place_revision, NEW.branch_name, NEW.business_address, NEW.latitude, NEW.longitude,
        NEW.coordinate_precision_metres, NEW.coordinate_source, NEW.supporting_evidence, NEW.approved_at)
       IS DISTINCT FROM
       (OLD.place_key, OLD.place_revision, OLD.branch_name, OLD.business_address, OLD.latitude, OLD.longitude,
        OLD.coordinate_precision_metres, OLD.coordinate_source, OLD.supporting_evidence, OLD.approved_at) THEN
      RAISE EXCEPTION 'Approved operating location cannot be mutated in place; submit a new revision' USING ERRCODE = '42501';
    END IF;
    IF NEW.revoked_at IS NULL THEN
      RAISE EXCEPTION 'Approved operating location can only transition to revoked' USING ERRCODE = '42501';
    END IF;
  END IF;

  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION enforce_supplier_operating_location_state() FROM PUBLIC;
CREATE TRIGGER protect_supplier_operating_location_state
  BEFORE INSERT OR UPDATE ON supplier_operating_location
  FOR EACH ROW EXECUTE FUNCTION enforce_supplier_operating_location_state();

CREATE FUNCTION enforce_supplier_operating_scope_state() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  parent_approved timestamptz;
  parent_revoked timestamptz;
  parent_provenance text;
  target_location uuid;
BEGIN
  target_location := CASE WHEN TG_OP = 'DELETE' THEN OLD.location_id ELSE NEW.location_id END;
  SELECT approved_at, revoked_at, location_provenance INTO parent_approved, parent_revoked, parent_provenance
    FROM public.supplier_operating_location
   WHERE id = target_location;

  IF parent_revoked IS NOT NULL THEN
    RAISE EXCEPTION 'Operating scope of a revoked location is immutable' USING ERRCODE = '42501';
  END IF;

  IF parent_approved IS NOT NULL AND parent_provenance <> 'reviewed-synthetic-fixture' THEN
    IF TG_OP = 'DELETE' OR TG_OP = 'INSERT' THEN
      RAISE EXCEPTION 'Operating scope of an approved location cannot be added or deleted' USING ERRCODE = '42501';
    END IF;
    IF (NEW.location_id, NEW.category_id, NEW.locality_keys, NEW.unit_capacity, NEW.party_capacity, NEW.capabilities)
       IS DISTINCT FROM
       (OLD.location_id, OLD.category_id, OLD.locality_keys, OLD.unit_capacity, OLD.party_capacity, OLD.capabilities) THEN
      RAISE EXCEPTION 'Operating scope of an approved location cannot be mutated in place' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION enforce_supplier_operating_scope_state() FROM PUBLIC;
CREATE TRIGGER protect_supplier_operating_scope_state
  BEFORE INSERT OR UPDATE OR DELETE ON supplier_operating_scope
  FOR EACH ROW EXECUTE FUNCTION enforce_supplier_operating_scope_state();

CREATE TABLE supplier_operating_location_event (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id uuid NOT NULL REFERENCES supplier_operating_location(id),
  branch_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  action text NOT NULL CHECK (
    action IN ('created', 'updated', 'submitted', 'under_review', 'approved', 'changes_requested', 'rejected', 'revoked', 'superseded')
  ),
  actor_id text NOT NULL REFERENCES "user"(id),
  actor_role text NOT NULL CHECK (actor_role IN ('supplier', 'operator')),
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 1000),
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX supplier_operating_location_event_branch_idx
  ON supplier_operating_location_event (branch_id, occurred_at DESC);

CREATE TABLE geographic_location_operator (
  user_id text PRIMARY KEY REFERENCES "user"(id),
  auth_generation integer NOT NULL CHECK (auth_generation >= 0),
  granted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- Transaction-level lock for geographic location verification authority without
-- granting UPDATE on geographic_location_operator to the runtime role.
CREATE FUNCTION lock_geographic_location_operator(account_id text) RETURNS integer
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT o.auth_generation
    FROM public.geographic_location_operator o
    JOIN public."user" u ON u.id = o.user_id
   WHERE o.user_id = account_id AND o.auth_generation = u.decision_auth_generation
   FOR SHARE OF o
$$;
REVOKE ALL ON FUNCTION lock_geographic_location_operator(text) FROM PUBLIC;

CREATE OR REPLACE VIEW live_geographic_grant AS
SELECT g.id
FROM supplier_opportunity g
JOIN geographic_match_job j ON j.id = g.match_job_id AND j.mode = 'automatic'
JOIN geographic_place a ON (a.place_key, a.revision) = (j.anchor_key, j.anchor_revision)
JOIN supplier_operating_location b ON b.id = g.operating_location_id
JOIN geographic_place p ON (p.place_key, p.revision) = (b.place_key, b.place_revision)
JOIN supplier_operating_scope s ON (s.location_id, s.category_id) = (b.id, g.category_id)
WHERE a.verified_at IS NOT NULL AND a.retired_at IS NULL
  AND p.verified_at IS NOT NULL AND p.retired_at IS NULL
  AND b.approved_at IS NOT NULL AND b.revoked_at IS NULL AND s.revoked_at IS NULL
  AND (a.provenance = 'reviewed-synthetic-fixture') = (p.provenance = 'reviewed-synthetic-fixture')
  AND (p.provenance = 'reviewed-synthetic-fixture') = (b.location_provenance = 'reviewed-synthetic-fixture');

-- Down Migration
-- Forward-only.
