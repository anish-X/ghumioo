-- Up Migration
ALTER TABLE anonymous_offer
  DROP CONSTRAINT anonymous_offer_category_id_check,
  ADD CHECK (category_id IN ('transport','bus-rentals','hotels-stays','tours-experiences'));

ALTER TABLE quotation_publication_event
  DROP CONSTRAINT quotation_publication_event_policy_check,
  DROP CONSTRAINT quotation_publication_event_check,
  ADD CHECK (policy IN ('anonymous-mobility-fixture-v1','anonymous-mobility-automatic-v2','anonymous-hotel-room-night-v1','anonymous-tour-fixture-v1')),
  ADD CHECK (
    (principal = 'system' AND staff_id IS NULL AND staff_auth_generation IS NULL
      AND sequence = 1 AND policy IN ('anonymous-mobility-automatic-v2','anonymous-hotel-room-night-v1','anonymous-tour-fixture-v1')
      AND state IN ('published','held'))
    OR (principal = 'staff' AND staff_id IS NOT NULL AND staff_auth_generation IS NOT NULL
      AND ((policy = 'anonymous-mobility-fixture-v1' AND sequence = 1 AND state = 'suspended')
        OR (policy IN ('anonymous-mobility-automatic-v2','anonymous-hotel-room-night-v1','anonymous-tour-fixture-v1')
          AND sequence > 1 AND state IN ('held','released','rejected','suspended'))))
  );

ALTER TABLE anonymous_offer_version
  DROP CONSTRAINT anonymous_offer_version_check2,
  ADD CHECK (
    (policy_version = 'anonymous-mobility-fixture-v1' AND publication_sequence IS NULL AND publication_state IS NULL)
    OR (policy_version = 'anonymous-mobility-automatic-v2' AND publication_sequence IS NOT NULL AND publication_state IS NOT NULL)
    OR (policy_version = 'anonymous-hotel-room-night-v1' AND publication_sequence IS NOT NULL AND publication_state IS NOT NULL
      AND COALESCE(jsonb_typeof(terms->'hotel') = 'object',false))
    OR (policy_version = 'anonymous-tour-fixture-v1' AND publication_sequence IS NOT NULL AND publication_state IS NOT NULL
      AND COALESCE(jsonb_typeof(terms->'tour') = 'object',false))
  ),
  ADD COLUMN tour_source_version integer GENERATED ALWAYS AS (
    CASE WHEN policy_version = 'anonymous-tour-fixture-v1' THEN version END) STORED,
  ADD FOREIGN KEY (source_quotation_id, tour_source_version, submitter_auth_generation, membership_auth_generation)
    REFERENCES supplier_quotation_revision (quotation_id, version, submission_auth_generation, submission_membership_generation);

CREATE OR REPLACE FUNCTION bind_category_publication_policy() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE source_category text;
DECLARE geographic boolean;
DECLARE hotel_structured boolean;
DECLARE tour_structured boolean;
BEGIN
  SELECT b.category_id,g.match_job_id IS NOT NULL,COALESCE(jsonb_typeof(v.offer->'hotel') = 'object',false),
    COALESCE(jsonb_typeof(v.offer->'tour') = 'object',false)
  INTO source_category,geographic,hotel_structured,tour_structured
  FROM supplier_quotation_revision v
  JOIN supplier_quotation b ON b.id = v.quotation_id
  JOIN supplier_opportunity g ON g.id = b.opportunity_id
  WHERE (v.quotation_id,v.version,v.service_line_id) = (NEW.quotation_id,NEW.version,NEW.service_line_id);
  IF FOUND AND (
    (NEW.policy = 'anonymous-hotel-room-night-v1' AND (
      source_category <> 'hotels-stays' OR NOT geographic OR (NEW.state IN ('published','released') AND NOT hotel_structured)))
    OR (NEW.policy = 'anonymous-tour-fixture-v1' AND (source_category <> 'tours-experiences' OR NOT geographic
      OR (NEW.state IN ('published','released') AND NOT tour_structured)))
    OR (NEW.policy NOT IN ('anonymous-hotel-room-night-v1','anonymous-tour-fixture-v1') AND NEW.state IN ('published','released') AND source_category NOT IN ('transport','bus-rentals'))
  ) THEN
    RAISE EXCEPTION 'Publication policy does not match the source service' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
REVOKE EXECUTE ON FUNCTION bind_category_publication_policy() FROM PUBLIC;


-- The stored participant count retains exact service scope. Flat tours are billed once.
ALTER TABLE supplier_quotation_revision
  DROP COLUMN subtotal_minor,
  DROP COLUMN total_minor;
ALTER TABLE supplier_quotation_revision
  ADD COLUMN subtotal_minor bigint GENERATED ALWAYS AS
    (unit_price_minor * CASE WHEN offer->'tour'->>'basis' IN ('Per group','Per tour') THEN 1 ELSE quantity END) STORED,
  ADD COLUMN total_minor bigint GENERATED ALWAYS AS
    (unit_price_minor * CASE WHEN offer->'tour'->>'basis' IN ('Per group','Per tour') THEN 1 ELSE quantity END + charge_minor) STORED;
ALTER TABLE supplier_quotation_revision ADD CHECK (total_minor BETWEEN 1 AND 100000000000);

ALTER TABLE anonymous_offer_version DROP COLUMN customer_total_minor;
ALTER TABLE anonymous_offer_version
  ADD COLUMN customer_total_minor bigint GENERATED ALWAYS AS
    (customer_unit_minor * CASE WHEN terms->'tour'->>'basis' IN ('Per group','Per tour') THEN 1 ELSE quantity END + customer_charge_minor) STORED;
ALTER TABLE anonymous_offer_version ADD CHECK (supplier_total_minor = customer_total_minor);

CREATE FUNCTION consumer_quote_category(category text) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT RETURN category IN ('hotels-stays','transport','bus-rentals','tours-experiences');

-- Preserve completed jobs, grants, deliveries, quotations and preferences.
UPDATE geographic_match_candidate c SET status = 'skipped'
  FROM geographic_match_job j WHERE c.job_id = j.id AND NOT consumer_quote_category(j.category_id) AND c.status = 'pending';
UPDATE geographic_match_job SET status = 'suppressed', reason = 'scope_closed', lease_token = NULL, lease_until = NULL
  WHERE NOT consumer_quote_category(category_id) AND status IN ('queued','matching','failed');
UPDATE marketplace_notice_delivery d SET state='suppressed', reason='scope_closed', lease_token=NULL, lease_until=NULL
  FROM marketplace_notice n JOIN supplier_opportunity g ON g.id=n.opportunity_id
  WHERE d.notice_id=n.id AND NOT consumer_quote_category(g.category_id) AND d.state IN ('queued','retry','sending');

CREATE FUNCTION require_consumer_quote_category() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE category text;
BEGIN
  IF TG_TABLE_NAME = 'supplier_quotation_revision' THEN
    SELECT category_id INTO category FROM supplier_quotation WHERE id = NEW.quotation_id;
  ELSIF TG_TABLE_NAME = 'marketplace_notice' THEN
    SELECT category_id INTO category FROM supplier_opportunity WHERE id = NEW.opportunity_id;
  ELSE
    category := NEW.category_id;
  END IF;
  IF category IS NULL OR NOT consumer_quote_category(category) THEN
    RAISE EXCEPTION 'Service is outside the consumer quotation scope' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER consumer_request_service_insert BEFORE INSERT ON travel_request_service
  FOR EACH ROW EXECUTE FUNCTION require_consumer_quote_category();
CREATE TRIGGER consumer_matching_job_insert BEFORE INSERT ON geographic_match_job
  FOR EACH ROW EXECUTE FUNCTION require_consumer_quote_category();
CREATE TRIGGER consumer_opportunity_insert BEFORE INSERT ON supplier_opportunity
  FOR EACH ROW EXECUTE FUNCTION require_consumer_quote_category();
CREATE TRIGGER consumer_quotation_insert BEFORE INSERT ON supplier_quotation
  FOR EACH ROW EXECUTE FUNCTION require_consumer_quote_category();
CREATE TRIGGER consumer_quotation_revision_insert BEFORE INSERT ON supplier_quotation_revision
  FOR EACH ROW EXECUTE FUNCTION require_consumer_quote_category();
CREATE TRIGGER consumer_notice_insert BEFORE INSERT ON marketplace_notice
  FOR EACH ROW EXECUTE FUNCTION require_consumer_quote_category();
REVOKE EXECUTE ON FUNCTION require_consumer_quote_category() FROM PUBLIC;

-- Down Migration
-- Forward-only. Restore production-independent fixture databases from protected snapshots when needed.
