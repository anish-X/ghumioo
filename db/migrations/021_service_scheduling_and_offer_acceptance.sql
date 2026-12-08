-- Up Migration
ALTER TABLE travel_request_service ADD COLUMN service_schedule jsonb CHECK (
  service_schedule IS NULL OR (consumer_quote_category(category_id) AND jsonb_typeof(service_schedule) = 'object'
    AND octet_length(service_schedule::text) <= 1200)
);

CREATE FUNCTION consumer_line_deadline(submitted timestamptz, departure date, schedule jsonb)
RETURNS timestamptz LANGUAGE sql STABLE PARALLEL SAFE AS $$
  SELECT LEAST(submitted + interval '30 days',
    (CASE schedule #>> '{dates,mode}'
       WHEN 'exact' THEN nullif(schedule #>> '{dates,start}','')::date
       WHEN 'flexible' THEN NULL::date
       ELSE departure
     END)::timestamp AT TIME ZONE 'Asia/Kathmandu')
$$;
REVOKE EXECUTE ON FUNCTION consumer_line_deadline(timestamptz,date,jsonb) FROM PUBLIC;

ALTER TABLE travel_request ADD UNIQUE (id, customer_id);
ALTER TABLE supplier_quotation ADD UNIQUE (id, service_line_id, organization_id);
ALTER TABLE anonymous_offer_version ADD UNIQUE (offer_id, version, service_line_id, source_quotation_id);

CREATE TABLE consumer_offer_choice (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL,
  customer_id text NOT NULL,
  request_revision integer NOT NULL,
  service_line_id uuid NOT NULL,
  category_id text NOT NULL CHECK (consumer_quote_category(category_id)),
  offer_id uuid NOT NULL,
  offer_version integer NOT NULL,
  source_quotation_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  schedule jsonb NOT NULL CHECK (jsonb_typeof(schedule) = 'object' AND octet_length(schedule::text) <= 2200),
  terms jsonb NOT NULL,
  quantity integer NOT NULL,
  unit_minor bigint NOT NULL,
  charge_minor bigint NOT NULL,
  total_minor bigint NOT NULL CHECK (total_minor BETWEEN 1 AND 100000000000),
  valid_until timestamptz NOT NULL,
  chosen_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  policy text NOT NULL DEFAULT 'exact-terms-fixture-v1' CHECK (policy = 'exact-terms-fixture-v1'),
  close_reason text CHECK (close_reason IN ('cancelled','superseded','expired','unavailable')),
  closed_at timestamptz,
  CHECK ((closed_at IS NULL) = (close_reason IS NULL)),
  CHECK (closed_at IS NULL OR closed_at >= chosen_at),
  CHECK (valid_until > chosen_at),
  FOREIGN KEY (request_id, customer_id) REFERENCES travel_request(id, customer_id),
  FOREIGN KEY (service_line_id,request_id,request_revision,category_id)
    REFERENCES travel_request_service(line_id,request_id,revision,category_id),
  FOREIGN KEY (offer_id,request_id,request_revision,category_id)
    REFERENCES anonymous_offer(id,request_id,request_revision,category_id),
  FOREIGN KEY (offer_id,offer_version,service_line_id,source_quotation_id)
    REFERENCES anonymous_offer_version(offer_id,version,service_line_id,source_quotation_id),
  FOREIGN KEY (source_quotation_id,service_line_id,organization_id)
    REFERENCES supplier_quotation(id,service_line_id,organization_id)
);
CREATE UNIQUE INDEX consumer_offer_choice_open ON consumer_offer_choice(service_line_id) WHERE closed_at IS NULL;
CREATE INDEX consumer_offer_choice_request ON consumer_offer_choice(request_id,chosen_at DESC);
CREATE INDEX consumer_offer_choice_supplier ON consumer_offer_choice(organization_id,source_quotation_id);

CREATE FUNCTION fill_consumer_choice_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.closed_at IS NOT NULL OR NEW.closed_at IS NULL OR
       (to_jsonb(NEW) - ARRAY['closed_at','close_reason']) <> (to_jsonb(OLD) - ARRAY['closed_at','close_reason']) THEN
      RAISE EXCEPTION 'The chosen offer snapshot is immutable' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  SELECT v.terms,v.quantity,v.customer_unit_minor,v.customer_charge_minor,v.customer_total_minor,v.valid_until
    INTO NEW.terms,NEW.quantity,NEW.unit_minor,NEW.charge_minor,NEW.total_minor,NEW.valid_until
    FROM anonymous_offer_version v
    WHERE (v.offer_id,v.version,v.service_line_id,v.source_quotation_id) =
          (NEW.offer_id,NEW.offer_version,NEW.service_line_id,NEW.source_quotation_id);
  RETURN NEW;
END
$$;
CREATE TRIGGER consumer_choice_snapshot BEFORE INSERT OR UPDATE ON consumer_offer_choice
  FOR EACH ROW EXECUTE FUNCTION fill_consumer_choice_snapshot();
REVOKE EXECUTE ON FUNCTION fill_consumer_choice_snapshot() FROM PUBLIC;

CREATE TABLE consumer_availability_proposal (
  choice_id uuid PRIMARY KEY REFERENCES consumer_offer_choice(id),
  start_date date NOT NULL,
  end_date date NOT NULL CHECK (end_date >= start_date AND end_date - start_date < 365),
  proposed_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE TABLE consumer_availability_response (
  choice_id uuid PRIMARY KEY REFERENCES consumer_availability_proposal(choice_id),
  outcome text NOT NULL CHECK (outcome IN ('confirmed','declined','revision_required')),
  actor_id text NOT NULL REFERENCES "user"(id),
  actor_generation integer NOT NULL,
  membership_generation integer NOT NULL,
  responded_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE TABLE consumer_offer_acceptance (
  choice_id uuid PRIMARY KEY REFERENCES consumer_offer_choice(id),
  start_date date NOT NULL,
  end_date date NOT NULL CHECK (end_date >= start_date),
  accepted_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE FUNCTION bind_consumer_acceptance_dates() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE snapshot consumer_offer_choice%ROWTYPE;
BEGIN
  SELECT * INTO snapshot FROM consumer_offer_choice WHERE id = NEW.choice_id
    AND closed_at IS NULL AND valid_until > clock_timestamp() FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The selected offer has closed' USING ERRCODE = '23514';
  END IF;
  IF snapshot.terms #>> '{availability,mode}' = 'dated' THEN
    NEW.start_date := (snapshot.terms #>> '{availability,start}')::date;
    NEW.end_date := COALESCE((snapshot.terms #>> '{availability,end}')::date,NEW.start_date);
  ELSE
    SELECT p.start_date,p.end_date INTO NEW.start_date,NEW.end_date FROM consumer_availability_proposal p
      JOIN consumer_availability_response a USING (choice_id) WHERE p.choice_id = NEW.choice_id AND a.outcome = 'confirmed';
  END IF;
  IF NEW.start_date IS NULL OR NEW.start_date <= (statement_timestamp() AT TIME ZONE 'Asia/Kathmandu')::date THEN
    RAISE EXCEPTION 'Current confirmed dates are required' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER consumer_acceptance_dates BEFORE INSERT ON consumer_offer_acceptance
  FOR EACH ROW EXECUTE FUNCTION bind_consumer_acceptance_dates();
REVOKE EXECUTE ON FUNCTION bind_consumer_acceptance_dates() FROM PUBLIC;

CREATE TABLE consumer_acceptance_staff (
  user_id text PRIMARY KEY REFERENCES "user"(id),
  auth_generation integer NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  revoked_at timestamptz
);

-- Down Migration
-- Forward-only.
