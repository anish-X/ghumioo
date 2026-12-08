-- Up Migration

-- Only the cursor is mutable. Each save still writes a private immutable request revision.
CREATE TABLE travel_request_replacement (
  request_id uuid PRIMARY KEY REFERENCES travel_request (id),
  base_revision integer NOT NULL,
  draft_revision integer NOT NULL,
  FOREIGN KEY (request_id, base_revision) REFERENCES travel_request_revision (request_id, revision),
  FOREIGN KEY (request_id, draft_revision) REFERENCES travel_request_revision (request_id, revision),
  CHECK (draft_revision > base_revision)
);

ALTER TABLE travel_request ADD UNIQUE (id, customer_id);
ALTER TABLE supplier_quotation ADD UNIQUE (id, opportunity_id, request_id, request_revision, category_id);

-- A restored account or membership may use a current offer again after explicit review.
-- Retaining an authorization generation prevents an earlier preference from silently reappearing.
ALTER TABLE "user" ADD COLUMN decision_auth_generation integer NOT NULL DEFAULT 0;
ALTER TABLE organization_membership ADD COLUMN decision_auth_generation integer NOT NULL DEFAULT 0;

CREATE FUNCTION advance_user_decision_authorization() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (OLD.status, OLD."emailVerified") IS DISTINCT FROM (NEW.status, NEW."emailVerified") THEN
    NEW.decision_auth_generation := OLD.decision_auth_generation + 1;
  ELSE
    NEW.decision_auth_generation := OLD.decision_auth_generation;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER user_decision_authorization BEFORE UPDATE ON "user"
  FOR EACH ROW EXECUTE FUNCTION advance_user_decision_authorization();

CREATE FUNCTION advance_member_decision_authorization() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (OLD.status = 'active' AND OLD.role IN ('owner', 'admin')) IS DISTINCT FROM
     (NEW.status = 'active' AND NEW.role IN ('owner', 'admin')) THEN
    NEW.decision_auth_generation := OLD.decision_auth_generation + 1;
  ELSE
    NEW.decision_auth_generation := OLD.decision_auth_generation;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER member_decision_authorization BEFORE UPDATE ON organization_membership
  FOR EACH ROW EXECUTE FUNCTION advance_member_decision_authorization();

CREATE TABLE customer_quotation_selection (
  request_id uuid NOT NULL,
  customer_id text NOT NULL,
  request_revision integer NOT NULL,
  category_id text NOT NULL,
  change_number integer NOT NULL CHECK (change_number > 0),
  opportunity_id uuid,
  quotation_id uuid,
  quotation_version integer,
  customer_auth_generation integer,
  submitter_auth_generation integer,
  membership_auth_generation integer,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (request_id, request_revision, category_id, change_number),
  FOREIGN KEY (request_id, customer_id) REFERENCES travel_request (id, customer_id),
  FOREIGN KEY (request_id, request_revision, category_id)
    REFERENCES travel_request_service (request_id, revision, category_id),
  FOREIGN KEY (quotation_id, opportunity_id, request_id, request_revision, category_id)
    REFERENCES supplier_quotation (id, opportunity_id, request_id, request_revision, category_id),
  FOREIGN KEY (quotation_id, quotation_version) REFERENCES supplier_quotation_revision (quotation_id, version) MATCH FULL,
  CHECK (num_nonnulls(opportunity_id, quotation_id, quotation_version, customer_auth_generation,
                     submitter_auth_generation, membership_auth_generation) IN (0, 6))
);

ALTER TABLE account_operation_limit DROP CONSTRAINT account_operation_limit_operation_check;
ALTER TABLE account_operation_limit ADD CHECK (operation IN (
  'issue_invitation', 'accept_invitation', 'travel_request_create', 'travel_request_save', 'travel_request_submit',
  'supplier_application_create', 'supplier_application_save', 'supplier_application_submit', 'supplier_application_review',
  'opportunity_consent', 'opportunity_grant', 'opportunity_revoke', 'supplier_quotation_write', 'customer_selection_write'
));

-- Down Migration
-- Forward-only. Recover through a verified backup.
