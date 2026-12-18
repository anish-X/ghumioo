-- Up Migration

CREATE TABLE supplier_tour_revision (
  listing_id uuid NOT NULL REFERENCES supplier_listing(id),
  version integer NOT NULL CHECK (version > 0),
  application_id uuid NOT NULL REFERENCES supplier_application(id),
  application_version integer NOT NULL CHECK (application_version > 0),
  content jsonb NOT NULL CHECK (jsonb_typeof(content) = 'object' AND octet_length(content::text) < 24000),
  state text NOT NULL DEFAULT 'submitted' CHECK (state IN ('submitted', 'returned', 'published', 'withdrawn')),
  feedback text NOT NULL DEFAULT '' CHECK (char_length(feedback) <= 500),
  PRIMARY KEY (listing_id, version)
);

CREATE UNIQUE INDEX supplier_tour_one_current_revision ON supplier_tour_revision (listing_id)
  WHERE state IN ('submitted', 'published');

-- Down Migration
-- Forward-only. Disable the catalogue gate before recovering an earlier schema.
