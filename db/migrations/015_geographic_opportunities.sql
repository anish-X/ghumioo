-- Up Migration
CREATE TABLE geographic_place (
  place_key text NOT NULL CHECK (place_key ~ '^[a-z][a-z0-9-]{1,70}$'),
  revision integer NOT NULL CHECK (revision > 0),
  locality text NOT NULL CHECK (length(locality) BETWEEN 1 AND 100),
  province text,
  district text,
  latitude double precision NOT NULL CHECK (latitude BETWEEN 26 AND 31),
  longitude double precision NOT NULL CHECK (longitude BETWEEN 80 AND 89),
  precision_metres numeric NOT NULL CHECK (precision_metres > 0 AND precision_metres <= 1000),
  provenance text NOT NULL CHECK (provenance IN ('reviewed-synthetic-fixture')),
  verified_at timestamptz,
  retired_at timestamptz,
  PRIMARY KEY (place_key, revision),
  CHECK (retired_at IS NULL OR verified_at IS NULL OR retired_at >= verified_at)
);
CREATE UNIQUE INDEX one_current_geographic_place ON geographic_place(place_key)
  WHERE verified_at IS NOT NULL AND retired_at IS NULL;

CREATE TABLE supplier_operating_location (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid NOT NULL DEFAULT gen_random_uuid(),
  revision integer NOT NULL CHECK (revision > 0),
  organization_id uuid NOT NULL REFERENCES supplier_profile(organization_id),
  place_key text NOT NULL,
  place_revision integer NOT NULL,
  approved_at timestamptz,
  revoked_at timestamptz,
  UNIQUE (branch_id, revision),
  UNIQUE (id, organization_id),
  FOREIGN KEY (place_key,place_revision) REFERENCES geographic_place(place_key,revision),
  CHECK (revoked_at IS NULL OR approved_at IS NULL OR revoked_at >= approved_at)
);
CREATE UNIQUE INDEX one_active_branch_revision ON supplier_operating_location(branch_id)
  WHERE approved_at IS NOT NULL AND revoked_at IS NULL;
CREATE INDEX supplier_operating_location_lookup ON supplier_operating_location(place_key,place_revision,organization_id)
  WHERE approved_at IS NOT NULL AND revoked_at IS NULL;

CREATE TABLE supplier_operating_scope (
  location_id uuid NOT NULL REFERENCES supplier_operating_location(id),
  category_id text NOT NULL,
  locality_keys text[] NOT NULL CHECK (cardinality(locality_keys) BETWEEN 1 AND 25),
  unit_capacity integer CHECK (unit_capacity BETWEEN 1 AND 100000),
  party_capacity integer CHECK (party_capacity BETWEEN 1 AND 100000),
  capabilities text[] NOT NULL DEFAULT '{}',
  approved_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  revoked_at timestamptz,
  PRIMARY KEY (location_id,category_id),
  CHECK (revoked_at IS NULL OR revoked_at >= approved_at)
);
CREATE INDEX geographic_place_box ON geographic_place(latitude,longitude)
  INCLUDE (place_key,revision,verified_at)
  WHERE verified_at IS NOT NULL AND retired_at IS NULL;

-- Install the optional native index only on clusters where PostGIS is already
-- enabled by the database owner. The portable fallback is always available.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'postgis') THEN
    EXECUTE 'CREATE INDEX geographic_place_spheroid ON geographic_place USING gist
      ((ST_SetSRID(ST_MakePoint(longitude,latitude),4326)::geography))
      WHERE verified_at IS NOT NULL AND retired_at IS NULL';
  END IF;
END
$$;

CREATE TABLE geographic_match_job (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL,
  request_revision integer NOT NULL,
  category_id text NOT NULL,
  service_line_id uuid NOT NULL,
  consent_policy text NOT NULL,
  owner_generation integer NOT NULL CHECK (owner_generation >= 0),
  mode text NOT NULL CHECK (mode IN ('automatic','shadow')),
  policy text NOT NULL DEFAULT 'origin-50000-wgs84-fixture-v1' CHECK (policy = 'origin-50000-wgs84-fixture-v1'),
  deadline timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  cohort_at timestamptz,
  anchor_key text,
  anchor_revision integer,
  alternate_key text,
  alternate_revision integer,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN
    ('queued','matching','matched','no_match','location_required','shadow_complete','suppressed','expired','failed')),
  reason text CHECK (reason IN ('origin_unverified','service_location_unresolved','scope_closed','cutoff_expired','no_eligible_supplier','worker_failure')),
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  lease_token uuid,
  lease_until timestamptz,
  UNIQUE (service_line_id),
  UNIQUE (id, service_line_id),
  FOREIGN KEY (service_line_id,request_id,request_revision,category_id)
    REFERENCES travel_request_service(line_id,request_id,revision,category_id),
  FOREIGN KEY (request_id,request_revision,consent_policy)
    REFERENCES travel_opportunity_consent(request_id,revision,policy_version),
  FOREIGN KEY (anchor_key,anchor_revision) REFERENCES geographic_place(place_key,revision) MATCH FULL,
  FOREIGN KEY (alternate_key,alternate_revision) REFERENCES geographic_place(place_key,revision) MATCH FULL,
  CHECK ((lease_token IS NULL) = (lease_until IS NULL))
);
CREATE INDEX geographic_pending_jobs ON geographic_match_job(next_attempt_at,id) WHERE status IN ('queued','matching');

CREATE TABLE geographic_match_candidate (
  job_id uuid NOT NULL REFERENCES geographic_match_job(id),
  organization_id uuid NOT NULL,
  location_id uuid NOT NULL,
  anchor text NOT NULL CHECK (anchor IN ('origin','alternate')),
  distance_metres double precision NOT NULL CHECK (distance_metres >= 0 AND distance_metres <= 50000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','issued','skipped','shadow')),
  PRIMARY KEY (job_id,organization_id,anchor),
  UNIQUE (job_id,organization_id,location_id,anchor),
  FOREIGN KEY (location_id,organization_id) REFERENCES supplier_operating_location(id,organization_id)
);

ALTER TABLE supplier_opportunity ALTER COLUMN created_by DROP NOT NULL;
ALTER TABLE supplier_opportunity ADD COLUMN issuer text NOT NULL DEFAULT 'operator';
ALTER TABLE supplier_opportunity ADD COLUMN match_job_id uuid;
ALTER TABLE supplier_opportunity ADD COLUMN operating_location_id uuid;
ALTER TABLE supplier_opportunity ADD COLUMN match_anchor text GENERATED ALWAYS AS ('origin'::text) STORED;
ALTER TABLE supplier_opportunity ADD CHECK (
  (issuer = 'operator' AND created_by IS NOT NULL AND match_job_id IS NULL AND operating_location_id IS NULL) OR
  (issuer = 'geographic_worker' AND created_by IS NULL AND match_job_id IS NOT NULL AND operating_location_id IS NOT NULL)
);
ALTER TABLE supplier_opportunity ADD FOREIGN KEY (match_job_id,service_line_id) REFERENCES geographic_match_job(id,service_line_id);
ALTER TABLE supplier_opportunity ADD FOREIGN KEY (match_job_id,organization_id,operating_location_id,match_anchor)
  REFERENCES geographic_match_candidate(job_id,organization_id,location_id,anchor);
ALTER TABLE supplier_opportunity ADD UNIQUE (id, organization_id);
CREATE UNIQUE INDEX geographic_opportunity_line_org ON supplier_opportunity(organization_id,service_line_id);

-- Only active approved provenance survives. All consumer reads still enforce
-- the original request, consent, member and organization checks independently.
CREATE VIEW live_geographic_grant AS
SELECT g.id
FROM supplier_opportunity g
JOIN geographic_match_job j ON j.id = g.match_job_id AND j.mode = 'automatic'
JOIN geographic_place a ON (a.place_key,a.revision) = (j.anchor_key,j.anchor_revision)
JOIN supplier_operating_location b ON b.id = g.operating_location_id
JOIN geographic_place p ON (p.place_key,p.revision) = (b.place_key,b.place_revision)
JOIN supplier_operating_scope s ON (s.location_id,s.category_id) = (b.id,g.category_id)
WHERE a.verified_at IS NOT NULL AND a.retired_at IS NULL
  AND p.verified_at IS NOT NULL AND p.retired_at IS NULL
  AND b.approved_at IS NOT NULL AND b.revoked_at IS NULL AND s.revoked_at IS NULL;

CREATE TABLE geographic_fixture_operator (
  user_id text PRIMARY KEY REFERENCES "user"(id),
  auth_generation integer NOT NULL CHECK (auth_generation >= 0)
);
-- Down Migration
-- Forward-only.
