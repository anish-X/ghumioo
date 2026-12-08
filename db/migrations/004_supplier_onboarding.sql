-- Up Migration

CREATE TABLE supplier_application (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  applicant_id text NOT NULL REFERENCES "user" (id),
  status text NOT NULL DEFAULT 'draft' CHECK (
    status IN ('draft', 'submitted', 'under_review', 'action_required', 'approved', 'rejected', 'withdrawn')
  ),
  revision integer NOT NULL DEFAULT 1 CHECK (revision BETWEEN 1 AND 1000),
  version integer NOT NULL DEFAULT 1 CHECK (version >= revision),
  organization_id uuid UNIQUE REFERENCES supplier_profile (organization_id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((status = 'approved') = (organization_id IS NOT NULL))
);

CREATE UNIQUE INDEX supplier_application_one_open ON supplier_application (applicant_id)
  WHERE status IN ('draft', 'submitted', 'under_review', 'action_required');
CREATE INDEX supplier_application_by_applicant ON supplier_application (applicant_id, updated_at DESC, id);
CREATE INDEX supplier_application_review_queue ON supplier_application (status, updated_at DESC, id)
  WHERE status <> 'draft';

CREATE TABLE supplier_application_revision (
  application_id uuid NOT NULL REFERENCES supplier_application (id),
  revision integer NOT NULL CHECK (revision BETWEEN 1 AND 1000),
  business_name text NOT NULL CHECK (char_length(business_name) <= 100),
  content jsonb NOT NULL CHECK (jsonb_typeof(content) = 'object' AND octet_length(content::text) < 24000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (application_id, revision)
);

ALTER TABLE supplier_application ADD CONSTRAINT supplier_application_current_revision
  FOREIGN KEY (id, revision) REFERENCES supplier_application_revision (application_id, revision) DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE supplier_application_scope (
  application_id uuid NOT NULL,
  revision integer NOT NULL,
  kind text NOT NULL CHECK (kind IN ('category', 'destination')),
  value text NOT NULL CHECK (value ~ '^[a-z0-9-]{1,45}$'),
  PRIMARY KEY (application_id, revision, kind, value),
  FOREIGN KEY (application_id, revision) REFERENCES supplier_application_revision (application_id, revision)
);

CREATE TABLE supplier_application_event (
  application_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 1),
  revision integer NOT NULL,
  actor_id text NOT NULL REFERENCES "user" (id),
  action text NOT NULL,
  from_status text NOT NULL,
  to_status text NOT NULL,
  feedback text NOT NULL DEFAULT '' CHECK (char_length(feedback) <= 1000),
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (application_id, version),
  FOREIGN KEY (application_id, revision) REFERENCES supplier_application_revision (application_id, revision),
  CHECK (
    (action = 'submit' AND from_status IN ('draft', 'action_required') AND to_status = 'submitted') OR
    (action = 'begin_review' AND from_status = 'submitted' AND to_status = 'under_review') OR
    (action = 'request_corrections' AND from_status = 'under_review' AND to_status = 'action_required') OR
    (action = 'approve' AND from_status = 'under_review' AND to_status = 'approved') OR
    (action = 'reject' AND from_status = 'under_review' AND to_status = 'rejected') OR
    (action = 'withdraw' AND from_status IN ('draft', 'submitted', 'under_review', 'action_required') AND to_status = 'withdrawn')
  ),
  CHECK (action NOT IN ('request_corrections', 'approve', 'reject') OR char_length(btrim(feedback)) >= 8)
);

ALTER TABLE account_operation_limit DROP CONSTRAINT account_operation_limit_operation_check;
ALTER TABLE account_operation_limit ADD CHECK (operation IN (
  'issue_invitation', 'accept_invitation', 'travel_request_create', 'travel_request_save', 'travel_request_submit',
  'supplier_application_create', 'supplier_application_save', 'supplier_application_submit', 'supplier_application_review'
));

-- Down Migration
-- Forward-only. Recover through a verified backup.
