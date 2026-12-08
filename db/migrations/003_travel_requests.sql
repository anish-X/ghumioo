-- Up Migration

CREATE TABLE travel_request (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id text NOT NULL REFERENCES "user" (id),
  creation_key uuid NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'cancelled')),
  revision integer NOT NULL DEFAULT 1 CHECK (revision BETWEEN 1 AND 1000),
  source text NOT NULL CHECK (source IN ('planner', 'bus-rentals')),
  source_listing_id text CHECK (char_length(source_listing_id) BETWEEN 1 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (customer_id, creation_key),
  CHECK (source = 'bus-rentals' OR source_listing_id IS NULL)
);
CREATE INDEX travel_request_by_customer ON travel_request (customer_id, updated_at DESC, id);

CREATE TABLE travel_request_revision (
  request_id uuid NOT NULL REFERENCES travel_request (id),
  revision integer NOT NULL CHECK (revision BETWEEN 1 AND 1000),
  destination text NOT NULL CHECK (char_length(destination) <= 100),
  destination_id text CHECK (char_length(destination_id) BETWEEN 1 AND 100),
  starting_location text NOT NULL CHECK (char_length(starting_location) <= 100),
  starting_location_id text CHECK (char_length(starting_location_id) BETWEEN 1 AND 100),
  date_mode text NOT NULL CHECK (date_mode IN ('exact', 'flexible')),
  departure_date date,
  departure_time time(0),
  return_date date,
  duration integer CHECK (duration BETWEEN 1 AND 365),
  timezone text NOT NULL DEFAULT 'Asia/Kathmandu' CHECK (timezone = 'Asia/Kathmandu'),
  adults integer NOT NULL CHECK (adults BETWEEN 1 AND 200),
  children integer NOT NULL CHECK (children BETWEEN 0 AND 199),
  currency text NOT NULL DEFAULT 'NPR' CHECK (currency = 'NPR'),
  budget_minor bigint CHECK (budget_minor BETWEEN 1 AND 100000000000),
  budget_mode text NOT NULL CHECK (budget_mode IN ('maximum', 'flexible', 'estimate')),
  preferences jsonb NOT NULL CHECK (jsonb_typeof(preferences) = 'object'),
  editor_step smallint NOT NULL CHECK (editor_step BETWEEN 0 AND 4),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (request_id, revision),
  CHECK (destination_id IS NULL OR destination = ''),
  CHECK (starting_location_id IS NULL OR starting_location = ''),
  CHECK (adults + children <= 200),
  CHECK ((date_mode = 'exact') OR (departure_date IS NULL AND departure_time IS NULL AND return_date IS NULL)),
  CHECK (departure_time IS NULL OR departure_date IS NOT NULL),
  CHECK (return_date IS NULL OR (departure_date IS NOT NULL AND return_date BETWEEN departure_date AND departure_date + 364))
);
ALTER TABLE travel_request ADD CONSTRAINT travel_request_current_revision
  FOREIGN KEY (id, revision) REFERENCES travel_request_revision (request_id, revision) DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE travel_request_stop (
  request_id uuid NOT NULL,
  revision integer NOT NULL,
  position smallint NOT NULL CHECK (position BETWEEN 1 AND 12),
  location text NOT NULL CHECK (char_length(btrim(location)) <= 100),
  location_id text CHECK (char_length(location_id) BETWEEN 1 AND 100),
  day integer CHECK (day BETWEEN 1 AND 365),
  details text NOT NULL CHECK (char_length(details) <= 240),
  CHECK ((location_id IS NULL) <> (location = '')),
  PRIMARY KEY (request_id, revision, position),
  FOREIGN KEY (request_id, revision) REFERENCES travel_request_revision (request_id, revision)
);

CREATE TABLE travel_request_service (
  request_id uuid NOT NULL,
  revision integer NOT NULL,
  position smallint NOT NULL CHECK (position BETWEEN 1 AND 14),
  category_id text NOT NULL CHECK (char_length(category_id) BETWEEN 1 AND 40),
  quantity smallint NOT NULL CHECK (quantity BETWEEN 1 AND 200),
  required boolean NOT NULL,
  budget_minor bigint CHECK (budget_minor BETWEEN 1 AND 100000000000),
  preference text NOT NULL CHECK (char_length(preference) <= 100),
  details text NOT NULL CHECK (char_length(details) <= 500),
  PRIMARY KEY (request_id, revision, position),
  UNIQUE (request_id, revision, category_id),
  FOREIGN KEY (request_id, revision) REFERENCES travel_request_revision (request_id, revision)
);

ALTER TABLE account_operation_limit DROP CONSTRAINT account_operation_limit_operation_check;
ALTER TABLE account_operation_limit ADD CHECK (operation IN ('issue_invitation', 'accept_invitation', 'travel_request_create', 'travel_request_save', 'travel_request_submit'));

-- Down Migration
-- Forward-only. Recover through a verified backup.
