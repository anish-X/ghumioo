-- Up Migration
ALTER TABLE anonymous_offer
  DROP CONSTRAINT anonymous_offer_category_id_check,
  ADD CHECK (category_id IN ('transport','bus-rentals','hotels-stays'));

ALTER TABLE quotation_publication_event
  DROP CONSTRAINT quotation_publication_event_policy_check,
  DROP CONSTRAINT quotation_publication_event_check,
  ADD CHECK (policy IN ('anonymous-mobility-fixture-v1','anonymous-mobility-automatic-v2','anonymous-hotel-room-night-v1')),
  ADD CHECK (
    (principal = 'system' AND staff_id IS NULL AND staff_auth_generation IS NULL
      AND sequence = 1 AND policy IN ('anonymous-mobility-automatic-v2','anonymous-hotel-room-night-v1')
      AND state IN ('published','held'))
    OR (principal = 'staff' AND staff_id IS NOT NULL AND staff_auth_generation IS NOT NULL
      AND ((policy = 'anonymous-mobility-fixture-v1' AND sequence = 1 AND state = 'suspended')
        OR (policy IN ('anonymous-mobility-automatic-v2','anonymous-hotel-room-night-v1')
          AND sequence > 1 AND state IN ('held','released','rejected','suspended'))))
  );

ALTER TABLE anonymous_offer_version
  DROP CONSTRAINT anonymous_offer_version_check2,
  ADD CHECK (
    (policy_version = 'anonymous-mobility-fixture-v1' AND publication_sequence IS NULL AND publication_state IS NULL)
    OR (policy_version = 'anonymous-mobility-automatic-v2' AND publication_sequence IS NOT NULL AND publication_state IS NOT NULL)
    OR (policy_version = 'anonymous-hotel-room-night-v1' AND publication_sequence IS NOT NULL AND publication_state IS NOT NULL
      AND COALESCE(jsonb_typeof(terms->'hotel') = 'object',false))
  ),
  ADD COLUMN hotel_source_version integer GENERATED ALWAYS AS (
    CASE WHEN policy_version = 'anonymous-hotel-room-night-v1' THEN version END) STORED,
  ADD FOREIGN KEY (source_quotation_id, hotel_source_version, submitter_auth_generation, membership_auth_generation)
    REFERENCES supplier_quotation_revision (quotation_id, version, submission_auth_generation, submission_membership_generation);

CREATE FUNCTION bind_category_publication_policy() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE source_category text;
DECLARE geographic boolean;
DECLARE structured boolean;
BEGIN
  SELECT b.category_id,g.match_job_id IS NOT NULL,COALESCE(jsonb_typeof(v.offer->'hotel') = 'object',false)
  INTO source_category,geographic,structured
  FROM supplier_quotation_revision v
  JOIN supplier_quotation b ON b.id = v.quotation_id
  JOIN supplier_opportunity g ON g.id = b.opportunity_id
  WHERE (v.quotation_id,v.version,v.service_line_id) = (NEW.quotation_id,NEW.version,NEW.service_line_id);
  IF FOUND AND (
    (NEW.policy = 'anonymous-hotel-room-night-v1' AND (
      source_category <> 'hotels-stays' OR NOT geographic OR (NEW.state IN ('published','released') AND NOT structured)))
    OR (NEW.policy <> 'anonymous-hotel-room-night-v1' AND NEW.state IN ('published','released') AND source_category NOT IN ('transport','bus-rentals'))
  ) THEN
    RAISE EXCEPTION 'Publication policy does not match the source service' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER category_publication_policy BEFORE INSERT ON quotation_publication_event
  FOR EACH ROW EXECUTE FUNCTION bind_category_publication_policy();
REVOKE EXECUTE ON FUNCTION bind_category_publication_policy() FROM PUBLIC;

-- Down Migration
-- Forward-only. Disable hotel publication in the isolated launcher for operational recovery.
