-- Up Migration

CREATE TABLE customer_profile (
  user_id text PRIMARY KEY REFERENCES "user" (id),
  display_name text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 100),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE platform_administrator (
  user_id text PRIMARY KEY REFERENCES "user" (id),
  granted_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE organization (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL CHECK (type IN ('supplier', 'agency')),
  display_name text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 100),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, type)
);

CREATE TABLE supplier_profile (
  organization_id uuid PRIMARY KEY,
  organization_type text NOT NULL DEFAULT 'supplier' CHECK (organization_type = 'supplier'),
  business_name text NOT NULL CHECK (char_length(btrim(business_name)) BETWEEN 1 AND 100),
  verification_status text NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'rejected')),
  eligibility_status text NOT NULL DEFAULT 'ineligible' CHECK (eligibility_status IN ('ineligible', 'eligible')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, organization_type) REFERENCES organization (id, type),
  CHECK (eligibility_status = 'ineligible' OR verification_status = 'verified')
);

CREATE TABLE organization_membership (
  organization_id uuid NOT NULL REFERENCES organization (id),
  user_id text NOT NULL REFERENCES "user" (id),
  role text NOT NULL CHECK (role IN ('owner', 'admin', 'member')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, user_id),
  CHECK (role <> 'owner' OR status = 'active')
);
CREATE UNIQUE INDEX one_organization_owner ON organization_membership (organization_id) WHERE role = 'owner';
CREATE INDEX membership_by_user ON organization_membership (user_id, organization_id) WHERE status = 'active';

CREATE TABLE organization_invitation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organization (id),
  recipient_email text NOT NULL CHECK (recipient_email = lower(recipient_email)),
  role text NOT NULL CHECK (role IN ('admin', 'member')),
  code_digest bytea NOT NULL UNIQUE CHECK (octet_length(code_digest) = 32),
  issued_by text NOT NULL REFERENCES "user" (id),
  accepted_by text REFERENCES "user" (id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at > created_at),
  CHECK ((status = 'accepted') = (accepted_by IS NOT NULL))
);
CREATE UNIQUE INDEX one_pending_invitation ON organization_invitation (organization_id, recipient_email) WHERE status = 'pending';

CREATE TABLE audit_event (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id text REFERENCES "user" (id),
  action text NOT NULL,
  resource_type text NOT NULL,
  resource_id text NOT NULL,
  organization_id uuid REFERENCES organization (id),
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  metadata jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(metadata) = 'object'),
  CHECK (actor_id IS NOT NULL OR action = 'platform.administrator_bootstrapped')
);
CREATE INDEX audit_by_organization ON audit_event (organization_id, occurred_at, id);
CREATE INDEX audit_by_resource ON audit_event (resource_type, resource_id, occurred_at);

CREATE FUNCTION reject_audit_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_event is append-only' USING ERRCODE = '42501';
END;
$$;
CREATE TRIGGER append_only_audit BEFORE UPDATE OR DELETE OR TRUNCATE ON audit_event
  FOR EACH STATEMENT EXECUTE FUNCTION reject_audit_mutation();

CREATE TABLE account_operation_limit (
  user_id text NOT NULL REFERENCES "user" (id),
  operation text NOT NULL CHECK (operation IN ('issue_invitation', 'accept_invitation')),
  window_start timestamptz NOT NULL,
  attempts integer NOT NULL CHECK (attempts > 0),
  PRIMARY KEY (user_id, operation)
);

-- Down Migration
-- Foundation migrations are forward-only. Recover through a verified backup.
