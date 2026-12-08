-- Up Migration
-- A generation change permanently closes earlier grants. Legacy grants with
-- insufficient evidence of uninterrupted authorization are retained, closed.
ALTER TABLE supplier_opportunity ADD COLUMN customer_auth_generation integer;
UPDATE supplier_opportunity g SET customer_auth_generation = u.decision_auth_generation
FROM travel_request q JOIN "user" u ON u.id = q.customer_id
WHERE q.id = g.request_id AND u.status = 'active' AND u."emailVerified"
  AND (u.decision_auth_generation = 0 OR u."updatedAt" <= g.created_at);

CREATE FUNCTION bind_opportunity_customer_generation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  SELECT u.decision_auth_generation INTO NEW.customer_auth_generation
    FROM travel_request q JOIN "user" u ON u.id = q.customer_id
    WHERE q.id = NEW.request_id AND u.status = 'active' AND u."emailVerified"
    FOR SHARE OF u;
  IF NEW.customer_auth_generation IS NULL THEN
    RAISE EXCEPTION 'Request owner is not eligible for disclosure' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER opportunity_customer_generation BEFORE INSERT ON supplier_opportunity
  FOR EACH ROW EXECUTE FUNCTION bind_opportunity_customer_generation();
REVOKE EXECUTE ON FUNCTION bind_opportunity_customer_generation() FROM PUBLIC;

CREATE TABLE anonymous_offer_reviewer (
  user_id text NOT NULL REFERENCES "user" (id),
  request_id uuid NOT NULL,
  request_revision integer NOT NULL,
  category_id text NOT NULL CHECK (category_id IN ('transport', 'bus-rentals')),
  auth_generation integer NOT NULL CHECK (auth_generation >= 0),
  assigned_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  revoked_at timestamptz,
  PRIMARY KEY (user_id, request_id, request_revision, category_id),
  FOREIGN KEY (request_id, request_revision, category_id)
    REFERENCES travel_request_service (request_id, revision, category_id)
);

CREATE TABLE anonymous_offer (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id uuid NOT NULL,
  request_id uuid NOT NULL,
  request_revision integer NOT NULL,
  category_id text NOT NULL CHECK (category_id IN ('transport', 'bus-rentals')),
  source_quotation_id uuid NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  UNIQUE (id, source_quotation_id),
  UNIQUE (id, request_id, request_revision, category_id),
  FOREIGN KEY (source_quotation_id, opportunity_id, request_id, request_revision, category_id)
    REFERENCES supplier_quotation (id, opportunity_id, request_id, request_revision, category_id)
);
CREATE INDEX anonymous_offer_by_request ON anonymous_offer (request_id, request_revision, category_id);

CREATE TABLE anonymous_offer_review (
  source_quotation_id uuid NOT NULL,
  source_version integer NOT NULL,
  decision text NOT NULL CHECK (decision IN ('publish', 'hold', 'reject', 'unpublish')),
  reviewer_id text NOT NULL REFERENCES "user" (id),
  policy_version text NOT NULL CHECK (policy_version = 'anonymous-mobility-fixture-v1'),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY (source_quotation_id, source_version, decision),
  FOREIGN KEY (source_quotation_id, source_version)
    REFERENCES supplier_quotation_revision (quotation_id, version)
);
CREATE UNIQUE INDEX anonymous_offer_initial_review ON anonymous_offer_review (source_quotation_id, source_version)
  WHERE decision <> 'unpublish';

CREATE TABLE anonymous_offer_version (
  offer_id uuid NOT NULL,
  version integer NOT NULL,
  source_quotation_id uuid NOT NULL,
  review_decision text GENERATED ALWAYS AS ('publish'::text) STORED,
  policy_version text NOT NULL CHECK (policy_version = 'anonymous-mobility-fixture-v1'),
  terms jsonb NOT NULL CHECK (jsonb_typeof(terms) = 'object' AND octet_length(terms::text) <= 4096),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 200),
  customer_unit_minor bigint NOT NULL CHECK (customer_unit_minor BETWEEN 1 AND 100000000000),
  customer_charge_minor bigint NOT NULL CHECK (customer_charge_minor BETWEEN 0 AND 100000000000),
  customer_total_minor bigint GENERATED ALWAYS AS (customer_unit_minor * quantity + customer_charge_minor) STORED,
  supplier_total_minor bigint NOT NULL CHECK (supplier_total_minor BETWEEN 1 AND 100000000000),
  submitter_auth_generation integer NOT NULL CHECK (submitter_auth_generation >= 0),
  membership_auth_generation integer NOT NULL CHECK (membership_auth_generation >= 0),
  published_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  valid_until timestamptz NOT NULL CHECK (valid_until > published_at),
  PRIMARY KEY (offer_id, version),
  FOREIGN KEY (offer_id, source_quotation_id) REFERENCES anonymous_offer (id, source_quotation_id),
  FOREIGN KEY (source_quotation_id, version, review_decision)
    REFERENCES anonymous_offer_review (source_quotation_id, source_version, decision),
  CHECK (supplier_total_minor = customer_total_minor)
);

CREATE TABLE customer_offer_preference (
  request_id uuid NOT NULL,
  customer_id text NOT NULL,
  request_revision integer NOT NULL,
  category_id text NOT NULL,
  change_number integer NOT NULL CHECK (change_number > 0),
  offer_id uuid,
  offer_version integer,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY (request_id, request_revision, category_id, change_number),
  FOREIGN KEY (request_id, customer_id) REFERENCES travel_request (id, customer_id),
  FOREIGN KEY (request_id, request_revision, category_id)
    REFERENCES travel_request_service (request_id, revision, category_id),
  FOREIGN KEY (offer_id, request_id, request_revision, category_id)
    REFERENCES anonymous_offer (id, request_id, request_revision, category_id),
  FOREIGN KEY (offer_id, offer_version) REFERENCES anonymous_offer_version (offer_id, version) MATCH FULL
);

ALTER TABLE account_operation_limit DROP CONSTRAINT account_operation_limit_operation_check;
ALTER TABLE account_operation_limit ADD CHECK (operation IN (
  'issue_invitation', 'accept_invitation', 'travel_request_create', 'travel_request_save', 'travel_request_submit',
  'supplier_application_create', 'supplier_application_save', 'supplier_application_submit', 'supplier_application_review',
  'opportunity_consent', 'opportunity_grant', 'opportunity_revoke', 'supplier_quotation_write',
  'customer_selection_write', 'anonymous_offer_review'
));

-- Down Migration
-- Forward-only. Recover through a verified backup or gate off publication.
