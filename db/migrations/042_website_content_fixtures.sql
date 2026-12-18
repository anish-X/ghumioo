-- Up Migration

CREATE TABLE website_content_revision (
  target text NOT NULL CHECK (target ~ '^[a-z][a-z-]{0,31}$'),
  version integer NOT NULL CHECK (version > 0),
  action text NOT NULL CHECK (action IN ('draft_saved', 'published', 'restored')),
  content jsonb,
  selected_version integer,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (target, version),
  FOREIGN KEY (target, selected_version) REFERENCES website_content_revision (target, version),
  CHECK (content IS NULL OR (jsonb_typeof(content) = 'object' AND octet_length(content::text) <= 12000)),
  CHECK (
    (action = 'draft_saved' AND content IS NOT NULL AND selected_version IS NULL)
    OR (action IN ('published', 'restored') AND content IS NULL AND selected_version > 0 AND selected_version < version
      AND selected_version IS NOT NULL)
  )
);

CREATE INDEX website_content_published ON website_content_revision (target, version DESC)
  WHERE action IN ('published', 'restored');

REVOKE ALL ON website_content_revision FROM PUBLIC;

-- Down Migration
-- Forward-only. Disable the fixture feature and preserve editorial history.
