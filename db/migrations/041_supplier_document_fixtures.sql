-- Up Migration

-- Private, disposable fixture storage. The manifest holds an opaque reference to
-- this store. The application never accepts browser-supplied bytes in this phase.
CREATE TABLE supplier_document_fixture_object (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payload bytea NOT NULL CHECK (octet_length(payload) BETWEEN 1 AND 5242880)
);

CREATE TABLE supplier_application_document (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL,
  application_revision integer NOT NULL,
  kind text NOT NULL CHECK (kind IN ('business_registration', 'tax_registration', 'operating_licence')),
  category_id text,
  category_scope text GENERATED ALWAYS AS (CASE WHEN category_id IS NOT NULL THEN 'category' END) STORED,
  version integer NOT NULL CHECK (version BETWEEN 1 AND 48),
  object_id uuid UNIQUE REFERENCES supplier_document_fixture_object (id),
  media_type text NOT NULL CHECK (media_type = 'application/pdf'),
  byte_count integer NOT NULL CHECK (byte_count BETWEEN 1 AND 5242880),
  sha256 bytea NOT NULL CHECK (octet_length(sha256) = 32),
  scan_state text NOT NULL DEFAULT 'pending' CHECK (scan_state IN ('pending', 'clean', 'blocked', 'failed')),
  scanned_at timestamptz,
  decision text CHECK (decision IN ('approved', 'corrections_requested')),
  correction_reason text CHECK (correction_reason IN ('unreadable', 'wrong_document', 'outdated')),
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz,
  retain_until timestamptz NOT NULL DEFAULT (clock_timestamp() + interval '60 days'),
  purged_at timestamptz,
  FOREIGN KEY (application_id, application_revision)
    REFERENCES supplier_application_revision (application_id, revision),
  FOREIGN KEY (application_id, application_revision, category_scope, category_id)
    REFERENCES supplier_application_scope (application_id, revision, kind, value),
  UNIQUE NULLS NOT DISTINCT (application_id, kind, category_id, version),
  CHECK ((kind = 'operating_licence') = (category_id IS NOT NULL)),
  CHECK ((kind = 'operating_licence') = (expires_at IS NOT NULL)),
  CHECK (expires_at IS NULL OR (expires_at > created_at AND expires_at <= retain_until)),
  CHECK (retain_until > created_at),
  CHECK ((scan_state = 'pending') = (scanned_at IS NULL)),
  CHECK ((decision IS NULL) = (decided_at IS NULL)),
  CHECK (decision IS NULL OR scan_state = 'clean'),
  CHECK ((decision IS NOT DISTINCT FROM 'corrections_requested') = (correction_reason IS NOT NULL)),
  CHECK ((object_id IS NULL) = (purged_at IS NOT NULL)),
  CHECK (purged_at IS NULL OR purged_at >= retain_until)
);

REVOKE ALL ON supplier_application_document, supplier_document_fixture_object FROM PUBLIC;

-- Down Migration
-- Forward-only. Keep manifest history and leave the fixture flag disabled.
