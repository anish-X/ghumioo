-- Up Migration
ALTER TABLE geographic_place
  DROP CONSTRAINT geographic_place_verification_status_check,
  ADD CONSTRAINT geographic_place_verification_status_check CHECK (
    verification_status IN ('imported', 'uncertain', 'under_review', 'verified', 'rejected', 'retired')
  ),
  ADD COLUMN uncertainty_reason text NOT NULL DEFAULT '' CHECK (char_length(uncertainty_reason) <= 500),
  ADD COLUMN accuracy_basis text NOT NULL DEFAULT 'unknown' CHECK (
    accuracy_basis IN (
      'unknown',
      'operator_field_verification',
      'official_survey_reference',
      'corroborated_multiple_sources',
      'synthetic_fixture'
    )
  ),
  ADD COLUMN is_priority_destination boolean NOT NULL DEFAULT false;

UPDATE geographic_place
SET accuracy_basis = CASE
  WHEN provenance = 'reviewed-synthetic-fixture' THEN 'synthetic_fixture'
  WHEN verified_at IS NOT NULL THEN 'corroborated_multiple_sources'
  ELSE 'unknown'
END;

-- Ensure any newly inserted synthetic fixture rows get accuracy_basis = 'synthetic_fixture'
-- while real-world verified reference places must always declare an explicit review basis.
CREATE FUNCTION align_geographic_place_accuracy_basis() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.provenance = 'reviewed-synthetic-fixture' AND NEW.accuracy_basis = 'unknown' THEN
    NEW.accuracy_basis := 'synthetic_fixture';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION align_geographic_place_accuracy_basis() FROM PUBLIC;
CREATE TRIGGER align_geographic_place_accuracy_basis_trg
  BEFORE INSERT OR UPDATE ON geographic_place
  FOR EACH ROW EXECUTE FUNCTION align_geographic_place_accuracy_basis();

ALTER TABLE geographic_place
  ADD CONSTRAINT geographic_place_verified_accuracy_basis_check CHECK (
    verified_at IS NULL OR accuracy_basis <> 'unknown'
  ),
  ADD CONSTRAINT geographic_place_synthetic_accuracy_basis_check CHECK (
    (provenance = 'reviewed-synthetic-fixture') = (accuracy_basis = 'synthetic_fixture')
  );

ALTER TABLE supplier_operating_location
  ADD COLUMN change_type text NOT NULL DEFAULT 'initial' CHECK (
    change_type IN ('initial', 'non_geographic_correction', 'material_relocation')
  ),
  ADD COLUMN replaces_location_id uuid REFERENCES supplier_operating_location(id),
  ADD CONSTRAINT supplier_operating_location_real_precision_check CHECK (
    location_provenance = 'reviewed-synthetic-fixture'
    OR approved_at IS NULL
    OR (coordinate_precision_metres IS NOT NULL AND coordinate_precision_metres > 0 AND coordinate_precision_metres <= 1000)
  );

-- Dedicated partial index for real-world approved branch coordinates (portable PostgreSQL).
CREATE INDEX supplier_operating_location_coords_idx
  ON supplier_operating_location (latitude, longitude)
  INCLUDE (id, branch_id, organization_id, approved_at)
  WHERE location_provenance <> 'reviewed-synthetic-fixture'
    AND approved_at IS NOT NULL
    AND revoked_at IS NULL
    AND status = 'approved'
    AND latitude IS NOT NULL
    AND longitude IS NOT NULL;

-- Optional native PostGIS index on actual branch coordinates only if PostGIS is already enabled.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'postgis') THEN
    EXECUTE 'CREATE INDEX supplier_operating_location_spheroid ON supplier_operating_location USING gist
      ((ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography))
      WHERE location_provenance <> ''reviewed-synthetic-fixture''
        AND approved_at IS NOT NULL
        AND revoked_at IS NULL
        AND status = ''approved''
        AND latitude IS NOT NULL
        AND longitude IS NOT NULL';
  END IF;
END
$$;

ALTER TABLE supplier_operating_location_event
  DROP CONSTRAINT supplier_operating_location_event_action_check,
  ADD CONSTRAINT supplier_operating_location_event_action_check CHECK (
    action IN (
      'created',
      'updated',
      'submitted',
      'under_review',
      'approved',
      'changes_requested',
      'rejected',
      'revoked',
      'superseded',
      'relocation_declared',
      'closed'
    )
  );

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
  AND (a.provenance = 'reviewed-synthetic-fixture') = (p.provenance = 'reviewed-synthetic-fixture')
  AND (p.provenance = 'reviewed-synthetic-fixture') = (b.location_provenance = 'reviewed-synthetic-fixture');

-- Down Migration
-- Forward-only.
