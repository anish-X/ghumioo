-- Up Migration

ALTER TABLE supplier_opportunity ADD UNIQUE
  (id, organization_id, request_id, revision, category_id, application_id, application_revision);

CREATE TABLE supplier_quotation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id uuid NOT NULL UNIQUE,
  organization_id uuid NOT NULL,
  request_id uuid NOT NULL,
  request_revision integer NOT NULL,
  category_id text NOT NULL,
  application_id uuid NOT NULL,
  application_revision integer NOT NULL,
  created_by text NOT NULL REFERENCES "user" (id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  edit_version integer NOT NULL DEFAULT 1 CHECK (edit_version > 0),
  draft jsonb CHECK (jsonb_typeof(draft) = 'object' AND octet_length(draft::text) <= 16384),
  review_expires_at timestamptz,
  FOREIGN KEY (opportunity_id, organization_id, request_id, request_revision, category_id, application_id, application_revision)
    REFERENCES supplier_opportunity (id, organization_id, request_id, revision, category_id, application_id, application_revision),
  CHECK (draft IS NOT NULL OR review_expires_at IS NULL)
);
CREATE INDEX supplier_quotation_by_request ON supplier_quotation (request_id, request_revision, category_id);

CREATE TABLE supplier_quotation_revision (
  quotation_id uuid NOT NULL REFERENCES supplier_quotation (id),
  version integer NOT NULL CHECK (version BETWEEN 1 AND 20),
  source_edit_version integer NOT NULL CHECK (source_edit_version > 0),
  schema_version integer NOT NULL DEFAULT 1 CHECK (schema_version = 1),
  offer jsonb NOT NULL CHECK (jsonb_typeof(offer) = 'object' AND octet_length(offer::text) <= 16384),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 200),
  unit_price_minor bigint NOT NULL CHECK (unit_price_minor BETWEEN 1 AND 100000000000),
  charge_minor bigint NOT NULL CHECK (charge_minor BETWEEN 0 AND 100000000000),
  subtotal_minor bigint GENERATED ALWAYS AS (unit_price_minor * quantity) STORED,
  total_minor bigint GENERATED ALWAYS AS (unit_price_minor * quantity + charge_minor) STORED,
  submitted_by text NOT NULL REFERENCES "user" (id),
  submitted_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  valid_until timestamptz NOT NULL,
  PRIMARY KEY (quotation_id, version),
  UNIQUE (quotation_id, source_edit_version),
  CHECK (total_minor BETWEEN 1 AND 100000000000),
  CHECK (valid_until > submitted_at)
);

CREATE TABLE supplier_quotation_withdrawal (
  quotation_id uuid NOT NULL,
  version integer NOT NULL,
  withdrawn_by text NOT NULL REFERENCES "user" (id),
  withdrawn_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (quotation_id, version),
  FOREIGN KEY (quotation_id, version) REFERENCES supplier_quotation_revision (quotation_id, version)
);

ALTER TABLE account_operation_limit DROP CONSTRAINT account_operation_limit_operation_check;
ALTER TABLE account_operation_limit ADD CHECK (operation IN (
  'issue_invitation', 'accept_invitation', 'travel_request_create', 'travel_request_save', 'travel_request_submit',
  'supplier_application_create', 'supplier_application_save', 'supplier_application_submit', 'supplier_application_review',
  'opportunity_consent', 'opportunity_grant', 'opportunity_revoke', 'supplier_quotation_write'
));

-- Down Migration
-- Forward-only. Recover through a verified backup.
