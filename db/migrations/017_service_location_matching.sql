-- Up Migration
ALTER TABLE travel_request_service ADD COLUMN matching_location jsonb
  CHECK (matching_location IS NULL OR (
    jsonb_typeof(matching_location) = 'object'
    AND matching_location ?& ARRAY['known', 'custom']
    AND jsonb_typeof(matching_location->'known') = 'string'
    AND jsonb_typeof(matching_location->'custom') = 'string'
  ));

ALTER TABLE travel_opportunity_consent DROP CONSTRAINT travel_opportunity_consent_policy_version_check;
ALTER TABLE travel_opportunity_consent
  ADD CHECK (policy_version IN ('travel-opportunity-test-v1','travel-opportunity-service-v2')),
  ADD UNIQUE (request_id, revision);

ALTER TABLE geographic_match_job DROP CONSTRAINT geographic_match_job_policy_check;
ALTER TABLE geographic_match_job ADD CHECK (
  (policy, consent_policy) IN (
    ('origin-50000-wgs84-fixture-v1','travel-opportunity-test-v1'),
    ('service-50000-wgs84-fixture-v2','travel-opportunity-service-v2')
  )
);
ALTER TABLE geographic_match_candidate DROP CONSTRAINT geographic_match_candidate_anchor_check;
ALTER TABLE geographic_match_candidate ADD CHECK (anchor IN ('origin','alternate','service'));

ALTER TABLE supplier_opportunity DROP COLUMN match_anchor;
ALTER TABLE supplier_opportunity ADD COLUMN match_anchor text NOT NULL DEFAULT 'origin'
  CHECK (match_anchor IN ('origin','service'));
ALTER TABLE supplier_opportunity ADD FOREIGN KEY (match_job_id,organization_id,operating_location_id,match_anchor)
  REFERENCES geographic_match_candidate(job_id,organization_id,location_id,anchor);
-- Down Migration
-- Forward-only.
