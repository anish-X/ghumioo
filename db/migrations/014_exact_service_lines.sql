-- Up Migration
ALTER TABLE travel_request_service ADD COLUMN line_id uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE travel_request_service ADD UNIQUE (line_id);
ALTER TABLE travel_request_service ADD UNIQUE (line_id, request_id, revision, category_id);

CREATE FUNCTION bind_request_line() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE bound uuid;
BEGIN
  SELECT line_id INTO bound FROM travel_request_service
  WHERE (request_id, revision, category_id) =
    (NEW.request_id, (to_jsonb(NEW)->>TG_ARGV[0])::integer, NEW.category_id);
  IF bound IS NULL OR (NEW.service_line_id IS NOT NULL AND NEW.service_line_id <> bound) THEN
    RAISE EXCEPTION 'Service line does not match its exact request scope' USING ERRCODE = '23503';
  END IF;
  NEW.service_line_id := bound;
  RETURN NEW;
END
$$;

DO $$
DECLARE target text; rev text;
BEGIN
  FOREACH target IN ARRAY ARRAY['supplier_opportunity','supplier_quotation','anonymous_offer',
    'customer_offer_preference','customer_quotation_selection','anonymous_offer_reviewer'] LOOP
    rev := CASE WHEN target = 'supplier_opportunity' THEN 'revision' ELSE 'request_revision' END;
    EXECUTE format('ALTER TABLE %I ADD COLUMN service_line_id uuid', target);
    EXECUTE format('UPDATE %I t SET service_line_id = l.line_id FROM travel_request_service l
      WHERE (t.request_id,t.%I,t.category_id) = (l.request_id,l.revision,l.category_id)', target, rev);
    EXECUTE format('ALTER TABLE %I ALTER service_line_id SET NOT NULL,
      ADD FOREIGN KEY (service_line_id,request_id,%I,category_id)
      REFERENCES travel_request_service (line_id,request_id,revision,category_id)', target, rev);
    EXECUTE format('CREATE TRIGGER exact_service_line BEFORE INSERT ON %I
      FOR EACH ROW EXECUTE FUNCTION bind_request_line(%L)', target, rev);
  END LOOP;
END
$$;

ALTER TABLE supplier_quotation ADD UNIQUE (id, service_line_id);
ALTER TABLE anonymous_offer ADD UNIQUE (id, service_line_id);

CREATE FUNCTION inherit_request_line() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE bound uuid;
BEGIN
  EXECUTE format('SELECT service_line_id FROM %I WHERE id = $1', TG_ARGV[0])
    INTO bound USING (to_jsonb(NEW)->>TG_ARGV[1])::uuid;
  IF bound IS NULL OR (NEW.service_line_id IS NOT NULL AND NEW.service_line_id <> bound) THEN
    RAISE EXCEPTION 'Service line does not match its parent' USING ERRCODE = '23503';
  END IF;
  NEW.service_line_id := bound;
  RETURN NEW;
END
$$;

DO $$
DECLARE target text; parent text; parent_column text;
BEGIN
  FOREACH target IN ARRAY ARRAY['supplier_quotation_revision','anonymous_offer_version','anonymous_offer_review'] LOOP
    parent := CASE WHEN target = 'anonymous_offer_version' THEN 'anonymous_offer' ELSE 'supplier_quotation' END;
    parent_column := CASE target WHEN 'anonymous_offer_version' THEN 'offer_id'
      WHEN 'anonymous_offer_review' THEN 'source_quotation_id' ELSE 'quotation_id' END;
    EXECUTE format('ALTER TABLE %I ADD COLUMN service_line_id uuid', target);
    EXECUTE format('UPDATE %I t SET service_line_id = p.service_line_id FROM %I p WHERE t.%I = p.id', target, parent, parent_column);
    EXECUTE format('ALTER TABLE %I ALTER service_line_id SET NOT NULL,
      ADD FOREIGN KEY (%I,service_line_id) REFERENCES %I (id,service_line_id)', target, parent_column, parent);
    EXECUTE format('CREATE TRIGGER exact_service_line BEFORE INSERT ON %I
      FOR EACH ROW EXECUTE FUNCTION inherit_request_line(%L,%L)', target, parent, parent_column);
  END LOOP;
END
$$;
REVOKE EXECUTE ON FUNCTION bind_request_line(), inherit_request_line() FROM PUBLIC;
-- Down Migration
-- Forward-only.
