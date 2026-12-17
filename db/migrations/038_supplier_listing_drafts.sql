-- Up Migration

CREATE TABLE supplier_listing (
  id uuid PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES supplier_profile (organization_id),
  category_id text NOT NULL CHECK (category_id ~ '^[a-z0-9-]{1,45}$'),
  content jsonb NOT NULL CHECK (jsonb_typeof(content) = 'object' AND octet_length(content::text) < 24000),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX supplier_listing_by_organization
  ON supplier_listing (organization_id, updated_at DESC, id);

ALTER TABLE account_operation_limit DROP CONSTRAINT account_operation_limit_operation_check;
ALTER TABLE account_operation_limit ADD CONSTRAINT account_operation_limit_operation_check CHECK (operation IN (
  'issue_invitation', 'accept_invitation', 'travel_request_create', 'travel_request_save', 'travel_request_submit',
  'supplier_application_create', 'supplier_application_save', 'supplier_application_submit', 'supplier_application_review',
  'opportunity_consent', 'opportunity_grant', 'opportunity_revoke', 'supplier_quotation_write',
  'customer_selection_write', 'anonymous_offer_review', 'supplier_listing_draft_write'
));

-- Down Migration
-- Forward-only. Gate off the draft route or recover from a verified backup.
