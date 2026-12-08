-- Up Migration

ALTER TABLE supplier_opportunity ADD UNIQUE
  (id, organization_id, request_id, revision, category_id, policy_version);

CREATE TABLE negotiation_conversation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id uuid NOT NULL UNIQUE,
  organization_id uuid NOT NULL,
  request_id uuid NOT NULL,
  request_revision integer NOT NULL,
  category_id text NOT NULL,
  customer_id text NOT NULL,
  policy_version text NOT NULL,
  quotation_id uuid NOT NULL,
  quotation_version integer NOT NULL,
  notice_version text NOT NULL CHECK (notice_version = 'negotiation-opening-v1'),
  customer_auth_generation integer NOT NULL CHECK (customer_auth_generation >= 0),
  last_sequence smallint NOT NULL DEFAULT 0 CHECK (last_sequence BETWEEN 0 AND 202),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (id, customer_id, organization_id),
  FOREIGN KEY (request_id, customer_id) REFERENCES travel_request (id, customer_id),
  FOREIGN KEY (opportunity_id, organization_id, request_id, request_revision, category_id, policy_version)
    REFERENCES supplier_opportunity (id, organization_id, request_id, revision, category_id, policy_version),
  FOREIGN KEY (quotation_id, opportunity_id, request_id, request_revision, category_id)
    REFERENCES supplier_quotation (id, opportunity_id, request_id, request_revision, category_id),
  FOREIGN KEY (quotation_id, quotation_version) REFERENCES supplier_quotation_revision (quotation_id, version)
);

CREATE INDEX negotiation_conversation_by_customer_time ON negotiation_conversation (customer_id, created_at);

CREATE TABLE negotiation_entry (
  conversation_id uuid NOT NULL,
  sequence smallint NOT NULL CHECK (sequence BETWEEN 1 AND 202),
  kind text NOT NULL CHECK (kind IN ('message', 'ended', 'permission_withdrawn')),
  side text NOT NULL CHECK (side IN ('traveller', 'supplier')),
  author_id text NOT NULL REFERENCES "user" (id),
  customer_id text NOT NULL,
  organization_id uuid NOT NULL,
  author_organization_id uuid GENERATED ALWAYS AS (CASE WHEN side = 'supplier' THEN organization_id END) STORED,
  actor_auth_generation integer NOT NULL CHECK (actor_auth_generation >= 0),
  membership_auth_generation integer CHECK (membership_auth_generation >= 0),
  command_id uuid NOT NULL,
  fingerprint bytea NOT NULL CHECK (octet_length(fingerprint) = 32),
  body text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (conversation_id, sequence),
  UNIQUE (conversation_id, author_id, command_id),
  FOREIGN KEY (conversation_id, customer_id, organization_id) REFERENCES negotiation_conversation (id, customer_id, organization_id),
  FOREIGN KEY (author_organization_id, author_id) REFERENCES organization_membership (organization_id, user_id),
  CHECK ((side = 'supplier') = (membership_auth_generation IS NOT NULL)),
  CHECK (side = 'supplier' OR author_id = customer_id),
  CHECK (kind <> 'permission_withdrawn' OR side = 'traveller'),
  CHECK (sequence <> 1 OR (kind = 'message' AND side = 'traveller')),
  CHECK ((kind = 'message' AND body IS NOT NULL AND sequence <= 200
         AND char_length(btrim(body)) BETWEEN 1 AND 1000 AND octet_length(body) <= 4000)
         OR (kind <> 'message' AND body IS NULL))
);

CREATE UNIQUE INDEX negotiation_single_lifecycle_event ON negotiation_entry (conversation_id, kind) WHERE kind <> 'message';
CREATE INDEX negotiation_message_by_actor_time ON negotiation_entry (author_id, created_at) WHERE kind = 'message';
CREATE INDEX negotiation_supplier_message_by_org_time ON negotiation_entry (organization_id, created_at)
  WHERE kind = 'message' AND side = 'supplier';

CREATE TABLE negotiation_read_cursor (
  conversation_id uuid NOT NULL,
  actor_id text NOT NULL REFERENCES "user" (id),
  sequence smallint NOT NULL,
  actor_auth_generation integer NOT NULL CHECK (actor_auth_generation >= 0),
  membership_auth_generation integer CHECK (membership_auth_generation >= 0),
  PRIMARY KEY (conversation_id, actor_id),
  FOREIGN KEY (conversation_id, sequence) REFERENCES negotiation_entry (conversation_id, sequence)
);

-- Down Migration
-- Forward-only. Recover through a verified backup.
