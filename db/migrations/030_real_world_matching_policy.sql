-- Up Migration
-- Phase 6.3B.2B: Dedicated real-world matching policies, provenance isolation,
-- immutable anchor binding, and security-definer operator locking for retry.

-- Allow a previously verified geographic_place (verified_at IS NOT NULL) to transition
-- cleanly to verification_status = 'retired' when retired_at IS NOT NULL.
ALTER TABLE geographic_place DROP CONSTRAINT geographic_place_matching_eligibility_check;
ALTER TABLE geographic_place ADD CONSTRAINT geographic_place_matching_eligibility_check CHECK (
  verified_at IS NULL
  OR (retired_at IS NOT NULL AND verification_status = 'retired')
  OR (
    verification_status = 'verified'
    AND NOT is_broad_centroid
    AND precision_metres IS NOT NULL
    AND precision_metres > 0
    AND precision_metres <= 1000
  )
);

ALTER TABLE geographic_match_job DROP CONSTRAINT geographic_match_job_policy_pair;
ALTER TABLE geographic_match_job ADD CONSTRAINT geographic_match_job_policy_pair CHECK (
  (policy, consent_policy) IN (
    ('origin-50000-wgs84-fixture-v1', 'travel-opportunity-test-v1'),
    ('service-50000-wgs84-fixture-v2', 'travel-opportunity-service-v2'),
    ('package-50000-wgs84-fixture-v1', 'travel-opportunity-package-v1'),
    ('service-50000-wgs84-real-v1', 'travel-opportunity-service-v2'),
    ('package-50000-wgs84-real-v1', 'travel-opportunity-package-v1')
  )
  AND (consent_policy <> 'travel-opportunity-package-v1' OR category_id = 'tours-experiences')
  AND (
    policy NOT IN ('service-50000-wgs84-real-v1', 'package-50000-wgs84-real-v1')
    OR (anchor_key IS NOT NULL AND anchor_revision IS NOT NULL)
  )
);

CREATE FUNCTION enforce_geographic_match_job_policy() RETURNS trigger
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
  is_real_world := NEW.policy IN ('service-50000-wgs84-real-v1', 'package-50000-wgs84-real-v1');

  IF is_real_world AND right(current_database(), 5) <> '_test' THEN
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
REVOKE ALL ON FUNCTION enforce_geographic_match_job_policy() FROM PUBLIC;
CREATE TRIGGER protect_geographic_match_job_policy
  BEFORE INSERT OR UPDATE ON geographic_match_job
  FOR EACH ROW EXECUTE FUNCTION enforce_geographic_match_job_policy();

CREATE FUNCTION enforce_geographic_match_candidate_provenance() RETURNS trigger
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

  IF (job_policy IN ('service-50000-wgs84-real-v1', 'package-50000-wgs84-real-v1'))
     <> (loc_prov <> 'reviewed-synthetic-fixture') THEN
    RAISE EXCEPTION 'Candidate branch provenance must match the job matching policy' USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION enforce_geographic_match_candidate_provenance() FROM PUBLIC;
CREATE TRIGGER protect_geographic_match_candidate_provenance
  BEFORE INSERT ON geographic_match_candidate
  FOR EACH ROW EXECUTE FUNCTION enforce_geographic_match_candidate_provenance();

CREATE OR REPLACE VIEW live_geographic_grant AS
SELECT g.id
FROM supplier_opportunity g
JOIN geographic_match_job j ON j.id = g.match_job_id AND j.mode = 'automatic'
JOIN geographic_place a ON (a.place_key, a.revision) = (j.anchor_key, j.anchor_revision)
JOIN supplier_operating_location b ON b.id = g.operating_location_id
JOIN geographic_place p ON (p.place_key, p.revision) = (b.place_key, b.place_revision)
JOIN supplier_operating_scope s ON (s.location_id, s.category_id) = (b.id, g.category_id)
WHERE a.verified_at IS NOT NULL AND a.retired_at IS NULL AND a.verification_status = 'verified' AND NOT a.is_broad_centroid
  AND p.verified_at IS NOT NULL AND p.retired_at IS NULL AND p.verification_status = 'verified' AND NOT p.is_broad_centroid
  AND b.approved_at IS NOT NULL AND b.revoked_at IS NULL AND b.status = 'approved' AND s.revoked_at IS NULL
  AND (b.location_provenance = 'reviewed-synthetic-fixture' OR (b.latitude IS NOT NULL AND b.longitude IS NOT NULL))
  AND (a.provenance = 'reviewed-synthetic-fixture' OR a.accuracy_basis <> 'unknown')
  AND (p.provenance = 'reviewed-synthetic-fixture' OR p.accuracy_basis <> 'unknown')
  AND (a.provenance = 'reviewed-synthetic-fixture') = (p.provenance = 'reviewed-synthetic-fixture')
  AND (p.provenance = 'reviewed-synthetic-fixture') = (b.location_provenance = 'reviewed-synthetic-fixture')
  AND (j.policy IN ('service-50000-wgs84-real-v1', 'package-50000-wgs84-real-v1')) = (a.provenance <> 'reviewed-synthetic-fixture');

-- Tighten geographic location operator lock to require active, verified user and lock both rows.
CREATE OR REPLACE FUNCTION lock_geographic_location_operator(account_id text) RETURNS integer
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT o.auth_generation
    FROM public.geographic_location_operator o
    JOIN public."user" u ON u.id = o.user_id
   WHERE o.user_id = account_id
     AND u.status = 'active'
     AND u."emailVerified"
     AND o.auth_generation = u.decision_auth_generation
   FOR SHARE OF o, u
$$;
REVOKE ALL ON FUNCTION lock_geographic_location_operator(text) FROM PUBLIC;

-- Security-definer FOR SHARE lock for legacy fixture geographic operator permission.
CREATE FUNCTION lock_geographic_fixture_operator(account_id text) RETURNS integer
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT o.auth_generation
    FROM public.geographic_fixture_operator o
    JOIN public."user" u ON u.id = o.user_id
   WHERE o.user_id = account_id
     AND u.status = 'active'
     AND u."emailVerified"
     AND o.auth_generation = u.decision_auth_generation
   FOR SHARE OF o, u
$$;
REVOKE ALL ON FUNCTION lock_geographic_fixture_operator(text) FROM PUBLIC;

-- Allow authorized geographic location operators (as well as legacy fixture operators)
-- to approve consumer package providers while preserving conflict-of-interest checks.
CREATE OR REPLACE FUNCTION govern_consumer_package_provider() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM organization WHERE id = NEW.organization_id FOR UPDATE;
  IF TG_OP = 'UPDATE' THEN
    IF (to_jsonb(NEW) - 'revoked_at') <> (to_jsonb(OLD) - 'revoked_at') OR OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL THEN
      RAISE EXCEPTION 'Only one-way revocation is allowed' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF (
    NOT EXISTS (SELECT 1 FROM geographic_fixture_operator o JOIN "user" u ON u.id=o.user_id
      WHERE o.user_id=NEW.approved_by AND u.status='active' AND u."emailVerified" AND o.auth_generation=u.decision_auth_generation)
    AND NOT EXISTS (SELECT 1 FROM geographic_location_operator o JOIN "user" u ON u.id=o.user_id
      WHERE o.user_id=NEW.approved_by AND u.status='active' AND u."emailVerified" AND o.auth_generation=u.decision_auth_generation)
  )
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

-- Down Migration
-- Forward-only.
