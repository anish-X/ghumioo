-- Up Migration
CREATE TABLE marketplace_notice_preference (
  organization_id uuid NOT NULL,
  recipient_id text NOT NULL,
  email_enabled boolean NOT NULL DEFAULT true,
  sms_enabled boolean NOT NULL DEFAULT true,
  PRIMARY KEY (organization_id,recipient_id),
  FOREIGN KEY (organization_id,recipient_id) REFERENCES organization_membership(organization_id,user_id)
);

CREATE TABLE marketplace_notice (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  recipient_id text NOT NULL,
  recipient_generation integer NOT NULL,
  membership_generation integer NOT NULL,
  template text NOT NULL DEFAULT 'opportunity-v1' CHECK (template = 'opportunity-v1'),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  expires_at timestamptz NOT NULL,
  read_at timestamptz,
  UNIQUE (opportunity_id,recipient_id,template),
  FOREIGN KEY (opportunity_id,organization_id) REFERENCES supplier_opportunity(id,organization_id),
  FOREIGN KEY (organization_id,recipient_id) REFERENCES organization_membership(organization_id,user_id),
  CHECK (expires_at > created_at)
);
CREATE INDEX marketplace_notice_by_recipient ON marketplace_notice(recipient_id,organization_id,created_at DESC);

CREATE TABLE marketplace_notice_delivery (
  notice_id uuid NOT NULL REFERENCES marketplace_notice(id),
  channel text NOT NULL CHECK (channel IN ('in_app','email','sms')),
  state text NOT NULL CHECK (state IN ('queued','sending','accepted','delivered','retry','failed','ambiguous','suppressed')),
  attempts integer NOT NULL DEFAULT 0,
  due_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  lease_token uuid,
  lease_until timestamptz,
  accepted_at timestamptz,
  provider_ref text,
  reason text CHECK (reason IN ('scope_closed','channel_disabled','unsafe_recipient','retryable_rejection',
    'permanent_rejection','unknown_acceptance','worker_interrupted','retry_exhausted','provider_failed')),
  PRIMARY KEY (notice_id,channel),
  CHECK ((lease_token IS NULL) = (lease_until IS NULL))
);
CREATE INDEX marketplace_delivery_due ON marketplace_notice_delivery(due_at,notice_id,channel)
  WHERE state IN ('queued','retry','sending');

CREATE TABLE marketplace_notice_receipt (
  provider_event text PRIMARY KEY,
  notice_id uuid NOT NULL,
  channel text NOT NULL CHECK (channel = 'sms'),
  status text NOT NULL CHECK (status IN ('delivered','failed')),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  FOREIGN KEY (notice_id,channel) REFERENCES marketplace_notice_delivery(notice_id,channel)
);
-- Down Migration
-- Forward-only.
