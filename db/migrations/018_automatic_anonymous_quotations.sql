-- Up Migration
ALTER TABLE supplier_quotation_revision
  ADD COLUMN submission_auth_generation integer CHECK (submission_auth_generation >= 0),
  ADD COLUMN submission_membership_generation integer CHECK (submission_membership_generation >= 0),
  ADD CHECK ((submission_auth_generation IS NULL) = (submission_membership_generation IS NULL)),
  ADD UNIQUE (quotation_id, version, service_line_id),
  ADD UNIQUE (quotation_id, version, submission_auth_generation, submission_membership_generation);

CREATE TABLE quotation_fixture_staff (
  user_id text PRIMARY KEY REFERENCES "user" (id),
  auth_generation integer NOT NULL CHECK (auth_generation >= 0),
  can_read boolean NOT NULL DEFAULT false,
  can_decide boolean NOT NULL DEFAULT false,
  can_suspend boolean NOT NULL DEFAULT false,
  granted_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  revoked_at timestamptz,
  CHECK (can_read OR (NOT can_decide AND NOT can_suspend))
);

CREATE TABLE quotation_publication_event (
  quotation_id uuid NOT NULL,
  version integer NOT NULL,
  service_line_id uuid NOT NULL,
  sequence integer NOT NULL CHECK (sequence > 0),
  policy text NOT NULL CHECK (policy IN ('anonymous-mobility-fixture-v1','anonymous-mobility-automatic-v2')),
  state text NOT NULL CHECK (state IN ('published','held','released','rejected','suspended')),
  reason text CHECK (reason IN ('unsupported_terms','inconsistent_terms','category_unavailable','policy_concern','identity_risk','material_terms')),
  principal text NOT NULL CHECK (principal IN ('system','staff')),
  staff_id text REFERENCES "user" (id),
  staff_auth_generation integer CHECK (staff_auth_generation >= 0),
  occurred_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY (quotation_id, version, sequence),
  UNIQUE (quotation_id, version, service_line_id, sequence, policy, state),
  FOREIGN KEY (quotation_id, version, service_line_id)
    REFERENCES supplier_quotation_revision (quotation_id, version, service_line_id),
  CHECK (
    (principal = 'system' AND staff_id IS NULL AND staff_auth_generation IS NULL
      AND sequence = 1 AND policy = 'anonymous-mobility-automatic-v2' AND state IN ('published','held'))
    OR (principal = 'staff' AND staff_id IS NOT NULL AND staff_auth_generation IS NOT NULL
      AND ((policy = 'anonymous-mobility-fixture-v1' AND sequence = 1 AND state = 'suspended')
        OR (policy = 'anonymous-mobility-automatic-v2' AND sequence > 1 AND state IN ('held','released','rejected','suspended'))))
  ),
  CHECK ((state IN ('published','released')) = (reason IS NULL))
);

CREATE FUNCTION bind_automatic_quotation_decision() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE previous quotation_publication_event%ROWTYPE;
BEGIN
  IF NEW.policy = 'anonymous-mobility-fixture-v1' THEN
    IF NOT EXISTS (SELECT 1 FROM anonymous_offer_version WHERE
        (source_quotation_id, version, policy_version) = (NEW.quotation_id, NEW.version, NEW.policy)) THEN
      RAISE EXCEPTION 'Historical publication is missing' USING ERRCODE = '23503';
    END IF;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM supplier_quotation_revision WHERE
        (quotation_id, version) = (NEW.quotation_id, NEW.version) AND submission_auth_generation IS NOT NULL) THEN
      RAISE EXCEPTION 'Submission authority is missing' USING ERRCODE = '23503';
    END IF;
    IF NEW.sequence > 1 THEN
      SELECT * INTO previous FROM quotation_publication_event
        WHERE (quotation_id, version, sequence) = (NEW.quotation_id, NEW.version, NEW.sequence - 1);
      IF NOT FOUND OR previous.policy <> NEW.policy OR NOT (
        (previous.state = 'held' AND NEW.state IN ('released','rejected'))
        OR (previous.state IN ('published','released') AND NEW.state IN ('held','suspended'))
      ) THEN
        RAISE EXCEPTION 'Invalid quotation decision transition' USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER quotation_decision_scope BEFORE INSERT ON quotation_publication_event
  FOR EACH ROW EXECUTE FUNCTION bind_automatic_quotation_decision();
REVOKE EXECUTE ON FUNCTION bind_automatic_quotation_decision() FROM PUBLIC;

ALTER TABLE anonymous_offer_version DROP CONSTRAINT anonymous_offer_version_policy_version_check;
ALTER TABLE anonymous_offer_version DROP COLUMN review_decision;
ALTER TABLE anonymous_offer_version
  ADD COLUMN review_decision text GENERATED ALWAYS AS (
    CASE WHEN policy_version = 'anonymous-mobility-fixture-v1' THEN 'publish'::text END) STORED,
  ADD COLUMN publication_sequence integer,
  ADD COLUMN publication_state text CHECK (publication_state IN ('published','released')),
  ADD COLUMN automatic_source_version integer GENERATED ALWAYS AS (
    CASE WHEN policy_version = 'anonymous-mobility-automatic-v2' THEN version END) STORED,
  ADD CHECK (
    (policy_version = 'anonymous-mobility-fixture-v1' AND publication_sequence IS NULL AND publication_state IS NULL)
    OR (policy_version = 'anonymous-mobility-automatic-v2' AND publication_sequence IS NOT NULL AND publication_state IS NOT NULL)
  ),
  ADD FOREIGN KEY (source_quotation_id, version, review_decision)
    REFERENCES anonymous_offer_review (source_quotation_id, source_version, decision),
  ADD FOREIGN KEY (source_quotation_id, version, service_line_id)
    REFERENCES supplier_quotation_revision (quotation_id, version, service_line_id),
  ADD FOREIGN KEY (source_quotation_id, version, service_line_id, publication_sequence, policy_version, publication_state)
    REFERENCES quotation_publication_event (quotation_id, version, service_line_id, sequence, policy, state),
  ADD FOREIGN KEY (source_quotation_id, automatic_source_version, submitter_auth_generation, membership_auth_generation)
    REFERENCES supplier_quotation_revision (quotation_id, version, submission_auth_generation, submission_membership_generation);

CREATE INDEX supplier_quotation_revision_oversight ON supplier_quotation_revision (submitted_at DESC, quotation_id, version DESC);
-- Down Migration
-- Forward-only. Preserve publication provenance and disable the fixture gate for operational recovery.
