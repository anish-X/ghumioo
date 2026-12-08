-- Up Migration

ALTER TABLE travel_request_service ADD COLUMN attributes jsonb CHECK (jsonb_typeof(attributes) = 'object');
ALTER TABLE travel_request_service ADD COLUMN locations jsonb CHECK (jsonb_typeof(locations) = 'array');

-- Incomplete itinerary stops are allowed in private drafts. The submission
-- validator requires a location on each stop.
ALTER TABLE travel_request_stop DROP CONSTRAINT travel_request_stop_check;
ALTER TABLE travel_request_stop ADD CONSTRAINT travel_request_stop_location_exclusive
  CHECK (location_id IS NULL OR location = '');

-- Down Migration
-- Forward-only. Recover through a verified backup.
