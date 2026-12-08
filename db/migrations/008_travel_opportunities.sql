-- Up Migration

CREATE TABLE travel_opportunity_consent (
  request_id uuid NOT NULL,
  revision integer NOT NULL,
  policy_version text NOT NULL CHECK (policy_version = 'travel-opportunity-test-v1'),
  granted_by text NOT NULL REFERENCES "user" (id),
  granted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  withdrawn_at timestamptz,
  PRIMARY KEY (request_id, revision, policy_version),
  FOREIGN KEY (request_id, revision) REFERENCES travel_request_revision (request_id, revision),
  CHECK (expires_at > granted_at),
  CHECK (withdrawn_at IS NULL OR withdrawn_at >= granted_at)
);

CREATE TABLE supplier_opportunity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES supplier_profile (organization_id),
  request_id uuid NOT NULL,
  revision integer NOT NULL,
  category_id text NOT NULL,
  application_id uuid NOT NULL,
  application_revision integer NOT NULL,
  policy_version text NOT NULL,
  projection jsonb NOT NULL CHECK (jsonb_typeof(projection) = 'object' AND octet_length(projection::text) <= 2048),
  created_by text NOT NULL REFERENCES "user" (id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  revoked_by text REFERENCES "user" (id),
  revoked_at timestamptz,
  UNIQUE (organization_id, request_id, revision, category_id),
  FOREIGN KEY (request_id, revision, category_id) REFERENCES travel_request_service (request_id, revision, category_id),
  FOREIGN KEY (request_id, revision, policy_version) REFERENCES travel_opportunity_consent (request_id, revision, policy_version),
  FOREIGN KEY (application_id, application_revision) REFERENCES supplier_application_revision (application_id, revision),
  CHECK (expires_at > created_at),
  CHECK ((revoked_at IS NULL) = (revoked_by IS NULL)),
  CHECK (revoked_at IS NULL OR revoked_at >= created_at)
);
CREATE INDEX supplier_opportunity_by_request ON supplier_opportunity (request_id, created_at DESC, id);
CREATE INDEX supplier_opportunity_by_organization ON supplier_opportunity (organization_id, expires_at, id)
  WHERE revoked_at IS NULL;

ALTER TABLE account_operation_limit DROP CONSTRAINT account_operation_limit_operation_check;
ALTER TABLE account_operation_limit ADD CHECK (operation IN (
  'issue_invitation', 'accept_invitation', 'travel_request_create', 'travel_request_save', 'travel_request_submit',
  'supplier_application_create', 'supplier_application_save', 'supplier_application_submit', 'supplier_application_review',
  'opportunity_consent', 'opportunity_grant', 'opportunity_revoke'
));

-- Down Migration
-- Forward-only. Recover through a verified backup.
