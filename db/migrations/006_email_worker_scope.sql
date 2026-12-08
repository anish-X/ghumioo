-- Up Migration
-- Isolate mail workers for differently configured application origins sharing a DB.
ALTER TABLE transactional_email ADD COLUMN application_origin text;

DROP INDEX transactional_email_ready;
CREATE INDEX transactional_email_ready ON transactional_email (application_origin, available_at) WHERE state = 'queued';

-- Down Migration
-- Forward-only. Previously leased messages retain their original expiry.
