-- Up Migration
CREATE TABLE auth_challenge (
  id uuid PRIMARY KEY,
  purpose text NOT NULL CHECK (purpose IN ('register', 'reset', 'change_email')),
  subject text NOT NULL,
  destination text NOT NULL,
  token_digest bytea NOT NULL UNIQUE CHECK (octet_length(token_digest) = 32),
  context jsonb NOT NULL,
  expires_at timestamptz NOT NULL,
  UNIQUE (purpose, subject)
);

CREATE INDEX auth_challenge_expiry ON auth_challenge (expires_at);

CREATE TABLE transactional_email (
  id uuid PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('verify', 'reset', 'email_change', 'email_change_requested', 'email_changed', 'password_changed', 'invitation')),
  source_id uuid,
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'accepted', 'failed', 'cancelled')),
  payload text,
  attempts integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((state = 'queued') = (payload IS NOT NULL))
);

CREATE INDEX transactional_email_ready ON transactional_email (available_at) WHERE state = 'queued';
CREATE INDEX transactional_email_source ON transactional_email (source_id) WHERE state = 'queued';

-- Down Migration
-- Forward-only. Do not restore the legacy GET verification handler.
