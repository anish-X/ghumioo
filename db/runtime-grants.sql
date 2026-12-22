-- Run as the migration owner with psql -v runtime_role=ghumioo_app.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO :"runtime_role";

GRANT SELECT, INSERT, UPDATE ON "user" TO :"runtime_role";
GRANT SELECT, INSERT, UPDATE, DELETE ON "session", account, verification, "rateLimit" TO :"runtime_role";
GRANT SELECT ON platform_administrator TO :"runtime_role";
GRANT EXECUTE ON FUNCTION lock_platform_operator(text) TO :"runtime_role";
GRANT SELECT, INSERT ON operator_credential TO :"runtime_role";
GRANT UPDATE (signature_counter, backed_up, revoked_at) ON operator_credential TO :"runtime_role";
GRANT SELECT, DELETE ON operator_enrollment_authorization TO :"runtime_role";
GRANT SELECT, INSERT, DELETE ON operator_ceremony, operator_assurance TO :"runtime_role";
SELECT to_regclass('public.operator_totp_credential') IS NOT NULL AS has_operator_totp \gset
\if :has_operator_totp
GRANT SELECT, INSERT ON operator_totp_credential TO :"runtime_role";
GRANT UPDATE (last_step, revoked_at) ON operator_totp_credential TO :"runtime_role";
GRANT SELECT, INSERT, DELETE ON operator_totp_pending, operator_totp_recovery TO :"runtime_role";
\endif
GRANT SELECT, INSERT, UPDATE ON customer_profile, organization, organization_membership, supplier_profile,
  organization_invitation, account_operation_limit TO :"runtime_role";
GRANT INSERT ON audit_event TO :"runtime_role";

GRANT SELECT, INSERT ON travel_request, travel_request_revision, travel_request_stop, travel_request_service TO :"runtime_role";
GRANT UPDATE (revision, status, updated_at) ON travel_request TO :"runtime_role";

GRANT SELECT, INSERT ON supplier_application, supplier_application_revision, supplier_application_scope,
  supplier_application_event TO :"runtime_role";
GRANT UPDATE (status, revision, version, organization_id, updated_at) ON supplier_application TO :"runtime_role";
SELECT to_regclass('public.supplier_listing') IS NOT NULL AS has_supplier_listing \gset
\if :has_supplier_listing
GRANT SELECT, INSERT ON supplier_listing TO :"runtime_role";
GRANT UPDATE (content, version, updated_at) ON supplier_listing TO :"runtime_role";
\endif
SELECT to_regclass('public.supplier_tour_revision') IS NOT NULL AS has_supplier_tour_revision \gset
\if :has_supplier_tour_revision
GRANT SELECT, INSERT ON supplier_tour_revision TO :"runtime_role";
GRANT UPDATE (state, feedback) ON supplier_tour_revision TO :"runtime_role";
\endif

GRANT SELECT, INSERT, UPDATE, DELETE ON auth_challenge, transactional_email TO :"runtime_role";

GRANT SELECT, INSERT ON travel_opportunity_consent, supplier_opportunity TO :"runtime_role";
GRANT UPDATE (withdrawn_at) ON travel_opportunity_consent TO :"runtime_role";
GRANT UPDATE (revoked_at, revoked_by) ON supplier_opportunity TO :"runtime_role";

GRANT SELECT ON supplier_quotation, supplier_quotation_revision, supplier_quotation_withdrawal TO :"runtime_role";
REVOKE INSERT ON supplier_quotation, supplier_quotation_revision, supplier_quotation_withdrawal FROM :"runtime_role";
GRANT INSERT (opportunity_id, organization_id, request_id, request_revision, category_id, application_id, application_revision, created_by, draft)
  ON supplier_quotation TO :"runtime_role";
GRANT INSERT (quotation_id, version, source_edit_version, offer, quantity, unit_price_minor, charge_minor, submitted_by, valid_until)
  ON supplier_quotation_revision TO :"runtime_role";
GRANT INSERT (quotation_id, version, withdrawn_by) ON supplier_quotation_withdrawal TO :"runtime_role";
GRANT UPDATE (edit_version, draft, review_expires_at, updated_at) ON supplier_quotation TO :"runtime_role";

GRANT SELECT, INSERT, DELETE ON travel_request_replacement TO :"runtime_role";
GRANT UPDATE (draft_revision) ON travel_request_replacement TO :"runtime_role";
-- Legacy preferences are read only as compatibility evidence.
REVOKE ALL ON customer_quotation_selection FROM :"runtime_role";
REVOKE INSERT (request_id, customer_id, request_revision, category_id, change_number, opportunity_id,
  quotation_id, quotation_version, customer_auth_generation, submitter_auth_generation, membership_auth_generation)
  ON customer_quotation_selection FROM :"runtime_role";
GRANT SELECT ON customer_quotation_selection TO :"runtime_role";

-- Column privileges survive table-level REVOKE and must be retired separately.
REVOKE ALL ON negotiation_conversation, negotiation_entry, negotiation_read_cursor FROM :"runtime_role";
REVOKE INSERT (opportunity_id, organization_id, request_id, request_revision, category_id, customer_id,
  policy_version, quotation_id, quotation_version, notice_version, customer_auth_generation),
  UPDATE (last_sequence) ON negotiation_conversation FROM :"runtime_role";
REVOKE INSERT (conversation_id, sequence, kind, side, author_id, customer_id, organization_id,
  actor_auth_generation, membership_auth_generation, command_id, fingerprint, body)
  ON negotiation_entry FROM :"runtime_role";
REVOKE INSERT (conversation_id, actor_id, sequence, actor_auth_generation, membership_auth_generation),
  UPDATE (sequence, actor_auth_generation, membership_auth_generation) ON negotiation_read_cursor FROM :"runtime_role";

GRANT SELECT ON anonymous_offer_reviewer, anonymous_offer, anonymous_offer_review, anonymous_offer_version,
  customer_offer_preference TO :"runtime_role";
-- The reviewer authorization row is locked by the app, but no writable
-- capability column is granted. Row locking requires a column UPDATE privilege.
GRANT UPDATE (assigned_at) ON anonymous_offer_reviewer TO :"runtime_role";
GRANT INSERT (opportunity_id, request_id, request_revision, category_id, source_quotation_id)
  ON anonymous_offer TO :"runtime_role";
GRANT INSERT (source_quotation_id, source_version, decision, reviewer_id, policy_version)
  ON anonymous_offer_review TO :"runtime_role";
GRANT INSERT (offer_id, version, source_quotation_id, policy_version, terms, quantity, customer_unit_minor,
  customer_charge_minor, supplier_total_minor, submitter_auth_generation, membership_auth_generation, valid_until)
  ON anonymous_offer_version TO :"runtime_role";
GRANT INSERT (request_id, customer_id, request_revision, category_id, change_number, offer_id, offer_version)
  ON customer_offer_preference TO :"runtime_role";

GRANT SELECT ON geographic_place, supplier_operating_location, supplier_operating_scope, live_geographic_grant,
  geographic_match_job, geographic_match_candidate, geographic_fixture_operator TO :"runtime_role";
GRANT INSERT (request_id,request_revision,category_id,service_line_id,consent_policy,owner_generation,mode,deadline,policy,anchor_key,anchor_revision)
  ON geographic_match_job TO :"runtime_role";
GRANT INSERT (match_anchor) ON supplier_opportunity TO :"runtime_role";
GRANT UPDATE (status,reason,attempts,next_attempt_at,lease_token,lease_until,cohort_at,
  anchor_key,anchor_revision,alternate_key,alternate_revision) ON geographic_match_job TO :"runtime_role";
GRANT INSERT (job_id,organization_id,location_id,anchor,distance_metres,status),
  UPDATE (status) ON geographic_match_candidate TO :"runtime_role";
GRANT SELECT ON marketplace_notice, marketplace_notice_delivery, marketplace_notice_receipt, marketplace_notice_preference TO :"runtime_role";
GRANT INSERT (opportunity_id,organization_id,recipient_id,recipient_generation,membership_generation,expires_at),
  UPDATE (read_at) ON marketplace_notice TO :"runtime_role";
GRANT INSERT (notice_id,channel,state),
  UPDATE (state,attempts,due_at,lease_token,lease_until,accepted_at,provider_ref,reason) ON marketplace_notice_delivery TO :"runtime_role";
GRANT INSERT (provider_event,notice_id,channel,status) ON marketplace_notice_receipt TO :"runtime_role";
GRANT INSERT (organization_id,recipient_id,email_enabled,sms_enabled),
  UPDATE (email_enabled,sms_enabled) ON marketplace_notice_preference TO :"runtime_role";
-- Row-lock privilege for revalidating immutable maintenance data.
GRANT UPDATE (provenance, verification_status, uncertainty_reason, accuracy_basis, is_priority_destination,
  precision_metres, is_broad_centroid, verified_at, retired_at, reviewed_by, review_notes)
  ON geographic_place TO :"runtime_role";
GRANT INSERT (branch_id, revision, organization_id, place_key, place_revision, branch_name, business_address,
  latitude, longitude, coordinate_precision_metres, coordinate_source, location_provenance, status,
  change_type, replaces_location_id, supporting_evidence, validation_summary, submitted_by, submitted_at, created_by)
  ON supplier_operating_location TO :"runtime_role";
GRANT UPDATE (revision, place_key, place_revision, branch_name, business_address, latitude, longitude,
  coordinate_precision_metres, coordinate_source, status, change_type, supporting_evidence, validation_summary,
  submitted_by, submitted_at, approved_at, revoked_at, reviewed_by, reviewed_at, review_notes, updated_at)
  ON supplier_operating_location TO :"runtime_role";
GRANT INSERT (location_id, category_id, locality_keys, unit_capacity, party_capacity, capabilities, approved_at),
  UPDATE (approved_at, revoked_at),
  DELETE ON supplier_operating_scope TO :"runtime_role";
GRANT SELECT ON geographic_reference_import, geographic_admin_boundary, geographic_location_operator TO :"runtime_role";
GRANT SELECT, INSERT (location_id, branch_id, revision, action, actor_id, actor_role, notes)
  ON supplier_operating_location_event TO :"runtime_role";
GRANT EXECUTE ON FUNCTION lock_geographic_location_operator(text) TO :"runtime_role";
GRANT EXECUTE ON FUNCTION lock_geographic_fixture_operator(text) TO :"runtime_role";

GRANT INSERT (submission_auth_generation, submission_membership_generation) ON supplier_quotation_revision TO :"runtime_role";
GRANT SELECT ON quotation_fixture_staff, quotation_publication_event TO :"runtime_role";
-- Row locks protect capability checks. The runtime cannot grant or revoke capabilities.
GRANT UPDATE (granted_at) ON quotation_fixture_staff TO :"runtime_role";
GRANT INSERT (quotation_id,version,service_line_id,sequence,policy,state,reason,principal,staff_id,staff_auth_generation)
  ON quotation_publication_event TO :"runtime_role";
GRANT INSERT (publication_sequence,publication_state) ON anonymous_offer_version TO :"runtime_role";

-- Exact terms are copied by PostgreSQL. The runtime cannot rewrite them or alter decisions.
GRANT EXECUTE ON FUNCTION consumer_line_deadline(timestamptz,date,jsonb) TO :"runtime_role";
GRANT SELECT ON consumer_offer_choice,consumer_availability_proposal,consumer_availability_response,
  consumer_offer_acceptance,consumer_acceptance_staff TO :"runtime_role";
GRANT INSERT (request_id,customer_id,request_revision,service_line_id,category_id,offer_id,offer_version,
  source_quotation_id,organization_id,schedule), UPDATE (close_reason,closed_at) ON consumer_offer_choice TO :"runtime_role";
GRANT INSERT (choice_id,start_date,end_date) ON consumer_availability_proposal TO :"runtime_role";
GRANT INSERT (choice_id,outcome,actor_id,actor_generation,membership_generation) ON consumer_availability_response TO :"runtime_role";
GRANT INSERT (choice_id) ON consumer_offer_acceptance TO :"runtime_role";

-- Checkout rows are immutable. The only write path derives snapshots inside PostgreSQL.
GRANT SELECT ON consumer_demo_payment_policy,consumer_checkout_order,consumer_checkout_item,
  consumer_checkout_claim,consumer_checkout_staff TO :"runtime_role";
GRANT EXECUTE ON FUNCTION consumer_demo_payment_options(text,uuid,bigint,timestamptz),
  save_consumer_demo_checkout(text,uuid,integer,uuid,uuid[],uuid[]) TO :"runtime_role";
GRANT SELECT ON consumer_checkout_closure TO :"runtime_role";
GRANT EXECUTE ON FUNCTION close_consumer_demo_checkout(text,uuid,uuid) TO :"runtime_role";

-- The package scope is derived by the consent trigger. Approvals are maintained separately.
GRANT SELECT ON consumer_package_scope, consumer_package_provider TO :"runtime_role";

GRANT SELECT ON consumer_package_quotation, consumer_package_quotation_version, consumer_package_quotation_withdrawal TO :"runtime_role";
GRANT INSERT (opportunity_id,organization_id,request_id,request_revision,created_by,draft),
  UPDATE (edit_version,draft,review,review_expires_at,updated_at) ON consumer_package_quotation TO :"runtime_role";
GRANT INSERT (opportunity_id,version,source_edit_version,currency,total_minor,availability,allocations,submitted_by,
  submission_auth_generation,submission_membership_generation,valid_until) ON consumer_package_quotation_version TO :"runtime_role";
GRANT INSERT (opportunity_id,version,withdrawn_by) ON consumer_package_quotation_withdrawal TO :"runtime_role";

-- Phase 6.1B.3 package decisions. Exact terms, authority and timestamps are derived by triggers.
GRANT SELECT ON consumer_package_selection, consumer_package_reconfirmation,
  consumer_package_reconfirmation_response, consumer_package_acceptance, package_decision_audit TO :"runtime_role";
GRANT INSERT (request_id,request_revision,opportunity_id,version,customer_id),
  UPDATE (opportunity_id,version) ON consumer_package_selection TO :"runtime_role";
GRANT INSERT (request_id,request_revision,opportunity_id,version,customer_id)
  ON consumer_package_reconfirmation, consumer_package_acceptance TO :"runtime_role";
GRANT INSERT (opportunity_id,version,outcome,schedules,actor_id)
  ON consumer_package_reconfirmation_response TO :"runtime_role";

-- Phase 6.3B.3A durable asynchronous supplier notification infrastructure (least privilege).
GRANT SELECT ON supplier_notification_contact, supplier_notification_control TO :"runtime_role";
-- Row-lock privilege for FOR SHARE contact verification without granting contact-field mutation.
GRANT UPDATE (updated_at) ON supplier_notification_contact TO :"runtime_role";
GRANT SELECT ON supplier_notification_intent TO :"runtime_role";
GRANT INSERT (opportunity_id, organization_id, match_job_id, match_policy, event_type, correlation_id, delivery_mode)
  ON supplier_notification_intent TO :"runtime_role";
GRANT UPDATE (ingested_at) ON supplier_notification_intent TO :"runtime_role";
GRANT SELECT ON supplier_notification_job TO :"runtime_role";
GRANT INSERT (opportunity_id, organization_id, recipient_id, channel, purpose, match_policy, template_key,
  recipient_generation, membership_generation, idempotency_key, correlation_id, state, max_attempts,
  next_attempt_at, expires_at, suppression_reason, terminal_outcome, terminal_at, delivery_mode)
  ON supplier_notification_job TO :"runtime_role";
GRANT UPDATE (state, attempt_count, max_attempts, fencing_token, claim_token, claimed_by, claimed_at, lease_expires_at,
  last_dispatch_started_at, next_attempt_at, provider_name, provider_ref, accepted_at, last_failure_code,
  suppression_reason, terminal_outcome, terminal_at, updated_at)
  ON supplier_notification_job TO :"runtime_role";
GRANT SELECT ON supplier_notification_attempt TO :"runtime_role";
GRANT INSERT (job_id, attempt_number, fencing_token, worker_id, channel, provider_name, simulated,
  idempotency_key, correlation_id, outcome, failure_code, provider_ref, retry_after_seconds,
  duration_ms, started_at, completed_at)
  ON supplier_notification_attempt TO :"runtime_role";
GRANT UPDATE (outcome, failure_code, provider_ref, retry_after_seconds, duration_ms, completed_at)
  ON supplier_notification_attempt TO :"runtime_role";
GRANT SELECT, INSERT, UPDATE ON supplier_notification_rate_window TO :"runtime_role";
GRANT SELECT, INSERT, UPDATE ON supplier_notification_worker_heartbeat TO :"runtime_role";
-- Stage 1 simulated Resend idempotency ledger (isolated _test databases only; append-only).
GRANT SELECT ON supplier_notification_sim_ledger TO :"runtime_role";
GRANT INSERT (provider_name, idempotency_key, notification_id, correlation_id, provider_ref, simulated,
  dispatch_count, content_preview_length, accepted_at, updated_at)
  ON supplier_notification_sim_ledger TO :"runtime_role";
GRANT UPDATE (dispatch_count, updated_at) ON supplier_notification_sim_ledger TO :"runtime_role";

-- Phase 6.3B.3B.1A mandatory contact and account verification (least privilege).
GRANT SELECT ON user_contact TO :"runtime_role";
GRANT INSERT (user_id, phone_e164, phone_country, phone_verified_at, phone_verification_generation,
  phone_provenance, pending_phone_e164, pending_phone_country, pending_phone_requested_at)
  ON user_contact TO :"runtime_role";
GRANT UPDATE (phone_e164, phone_country, phone_verified_at, phone_verification_generation,
  phone_provenance, pending_phone_e164, pending_phone_country, pending_phone_requested_at, updated_at)
  ON user_contact TO :"runtime_role";

GRANT SELECT ON phone_verification_challenge TO :"runtime_role";
GRANT INSERT (id, user_id, purpose, phone_e164, phone_country, otp_digest, auth_generation,
  phone_generation, attempts, max_attempts, status, resend_available_at, created_at, expires_at)
  ON phone_verification_challenge TO :"runtime_role";
GRANT UPDATE (attempts, status, consumed_at, updated_at)
  ON phone_verification_challenge TO :"runtime_role";

-- Isolated Stage 1 simulated OTP outbox (_test DB only; AES-256-GCM encrypted payload; no DELETE).
GRANT SELECT ON phone_otp_sim_outbox TO :"runtime_role";
GRANT INSERT (id, challenge_id, user_id, purpose, destination_digest, delivery_mode, simulated,
  provider_name, encrypted_payload, created_at, expires_at)
  ON phone_otp_sim_outbox TO :"runtime_role";
GRANT UPDATE (encrypted_payload) ON phone_otp_sim_outbox TO :"runtime_role";

-- Phase 6.3B.3B.1B supplier notification management (least privilege).
GRANT SELECT ON supplier_notification_org_settings TO :"runtime_role";
GRANT INSERT (organization_id, sms_enabled, primary_sms_recipient_id, designation_generation,
  designated_at, designated_by, updated_by)
  ON supplier_notification_org_settings TO :"runtime_role";
GRANT UPDATE (sms_enabled, primary_sms_recipient_id, designation_generation,
  designated_at, designated_by, updated_by, updated_at)
  ON supplier_notification_org_settings TO :"runtime_role";

GRANT SELECT ON supplier_sms_recipient_consent TO :"runtime_role";
GRANT INSERT (organization_id, user_id, status, authorized_at, revoked_at, revocation_reason,
  phone_verification_generation, auth_generation, membership_generation, consent_generation)
  ON supplier_sms_recipient_consent TO :"runtime_role";
GRANT UPDATE (status, authorized_at, revoked_at, revocation_reason,
  phone_verification_generation, auth_generation, membership_generation, consent_generation, updated_at)
  ON supplier_sms_recipient_consent TO :"runtime_role";

GRANT SELECT ON supplier_opportunity_sms_reservation TO :"runtime_role";
GRANT INSERT (opportunity_id, organization_id, recipient_id, job_id, designation_generation,
  consent_generation, phone_verification_generation, delivery_mode)
  ON supplier_opportunity_sms_reservation TO :"runtime_role";
GRANT UPDATE (job_id) ON supplier_opportunity_sms_reservation TO :"runtime_role";

GRANT EXECUTE ON FUNCTION sync_supplier_contact_from_verified_personal(text, integer) TO :"runtime_role";

-- Least-privilege operator capability checks; runtime cannot grant or mutate capabilities.
GRANT SELECT ON notification_operator TO :"runtime_role";
GRANT EXECUTE ON FUNCTION lock_notification_operator(text) TO :"runtime_role";

-- Direct mock queue access belongs only to disposable fixture databases.
SELECT current_database() ~* '^[a-z0-9_]+_test$' AS otp_fixture_database,
  to_regclass('public.phone_otp_dispatch_receipt') IS NOT NULL AS otp_dispatch_schema \gset
\if :otp_dispatch_schema
\if :otp_fixture_database
-- Phase 6.3R.3B.1A local authentication OTP. Activation and balance controls remain migration-owner-only.
GRANT SELECT ON phone_otp_mock_control, phone_otp_dispatch_job, phone_otp_dispatch_receipt TO :"runtime_role";
GRANT EXECUTE ON FUNCTION lock_phone_otp_mock_control() TO :"runtime_role";
GRANT INSERT (id, challenge_id, purpose, account_key, recipient_key, template_id, template_version,
  max_segments, created_at, expires_at, encrypted_payload) ON phone_otp_dispatch_job TO :"runtime_role";
GRANT UPDATE (encrypted_payload, state, reason, fence, lease_until, admitted_at, reserved_segments, reserved_paisa)
  ON phone_otp_dispatch_job TO :"runtime_role";
GRANT INSERT (job_id, fence, outcome, code, provider_message_id, reported_credits, network)
  ON phone_otp_dispatch_receipt TO :"runtime_role";

-- Phase 6.3R.3B.1B explicit provider binding for local mock jobs and receipts.
GRANT INSERT (mock_provider) ON phone_otp_dispatch_job, phone_otp_dispatch_receipt TO :"runtime_role";
\else
REVOKE ALL ON phone_otp_mock_control, phone_otp_dispatch_job, phone_otp_dispatch_receipt FROM :"runtime_role";
REVOKE EXECUTE ON FUNCTION lock_phone_otp_mock_control() FROM :"runtime_role";
REVOKE INSERT (id, challenge_id, purpose, account_key, recipient_key, template_id, template_version,
  max_segments, created_at, expires_at, encrypted_payload, mock_provider),
  UPDATE (encrypted_payload, state, reason, fence, lease_until, admitted_at, reserved_segments, reserved_paisa)
  ON phone_otp_dispatch_job FROM :"runtime_role";
REVOKE INSERT (job_id, fence, outcome, code, provider_message_id, reported_credits, network, mock_provider)
  ON phone_otp_dispatch_receipt FROM :"runtime_role";
\endif
\endif

-- Supplier verification documents are restricted to disposable loopback fixtures.
SELECT current_database() ~* '^[a-z0-9_]+_test$' AS supplier_document_fixture_database,
  to_regclass('public.supplier_application_document') IS NOT NULL AS supplier_document_schema \gset
\if :supplier_document_schema
\if :supplier_document_fixture_database
GRANT SELECT ON supplier_application_document, supplier_document_fixture_object TO :"runtime_role";
GRANT INSERT (application_id, application_revision, kind, category_id, version, object_id, media_type, byte_count, sha256, expires_at)
  ON supplier_application_document TO :"runtime_role";
GRANT UPDATE (scan_state, scanned_at, decision, correction_reason, decided_at, object_id, purged_at)
  ON supplier_application_document TO :"runtime_role";
GRANT INSERT (payload), DELETE ON supplier_document_fixture_object TO :"runtime_role";
\endif
\endif

-- Website content fixtures use append-only revisions in disposable test databases.
SELECT current_database() ~* '^[a-z0-9_]+_test$' AS website_content_fixture_database,
  to_regclass('public.website_content_revision') IS NOT NULL AS website_content_schema \gset
\if :website_content_schema
\if :website_content_fixture_database
GRANT SELECT ON website_content_revision TO :"runtime_role";
GRANT INSERT (target, version, action, content, selected_version) ON website_content_revision TO :"runtime_role";
\endif
\endif

-- The preceding releases can apply this grant file without the additive pilot migration.
SELECT to_regclass('public.hosted_tours_pilot_authority') IS NOT NULL AS hosted_tours_pilot_schema \gset
\if :hosted_tours_pilot_schema
REVOKE ALL ON public.hosted_tours_pilot_authority FROM :"runtime_role";
REVOKE EXECUTE ON FUNCTION public.provision_hosted_tours_pilot_authority(text, integer, text),
  public.revoke_hosted_tours_pilot_authority(text, integer),
  public.protect_hosted_tours_pilot_authority() FROM :"runtime_role";
GRANT EXECUTE ON FUNCTION public.lock_hosted_tours_pilot_authority(text, integer, text) TO :"runtime_role";
\endif

-- The geographic admission evidence check is additive; historical releases
-- keep their existing grants and cannot read the private audit table.
SELECT to_regprocedure('public.hosted_tours_geographic_evidence(uuid,integer,text,integer,text,text,integer)') IS NOT NULL AS hosted_tours_geographic_schema \gset
\if :hosted_tours_geographic_schema
GRANT EXECUTE ON FUNCTION public.hosted_tours_geographic_evidence(uuid, integer, text, integer, text, text, integer) TO :"runtime_role";
\endif

SELECT to_regclass('public.hosted_tours_package_scope_grant') IS NOT NULL AS hosted_tours_package_schema \gset
\if :hosted_tours_package_schema
REVOKE ALL ON public.hosted_tours_package_scope_grant FROM :"runtime_role";
REVOKE EXECUTE ON FUNCTION public.provision_hosted_tours_package_scope_grant(integer,text),
  public.revoke_hosted_tours_package_scope_grant(integer,text) FROM :"runtime_role";
-- The old insert columns remain available for fixture consent. The protected
-- hosted binding is set only by the admission function.
REVOKE INSERT ON public.travel_opportunity_consent FROM :"runtime_role";
GRANT INSERT (request_id,revision,policy_version,granted_by,granted_at,expires_at,withdrawn_at)
  ON public.travel_opportunity_consent TO :"runtime_role";
GRANT EXECUTE ON FUNCTION public.record_hosted_tours_package_consent(uuid,integer,text,text,integer,text,text,integer,timestamptz),
  public.lock_hosted_tours_package_scope_grant(integer,text,uuid,integer),
  public.materialize_hosted_tours_package_scope(uuid,integer,text,text,integer,text,text,integer) TO :"runtime_role";
\endif

SELECT to_regclass('public.hosted_tours_matching_grant') IS NOT NULL AS hosted_tours_matching_schema \gset
\if :hosted_tours_matching_schema
REVOKE ALL ON public.hosted_tours_matching_grant FROM :"runtime_role";
REVOKE EXECUTE ON FUNCTION public.provision_hosted_tours_matching_grant(integer,text),
  public.revoke_hosted_tours_matching_grant(integer,text) FROM :"runtime_role";
GRANT EXECUTE ON FUNCTION public.admit_hosted_tours_match(uuid,integer,text,text,integer,text),
  public.claim_hosted_tours_match(text,integer,text),
  public.lock_hosted_tours_match_execution(uuid,uuid,text,integer,text),
  public.finish_hosted_tours_match(uuid,uuid,text,integer,text,jsonb),
  public.fail_hosted_tours_match(uuid,uuid) TO :"runtime_role";
\endif

SELECT to_regclass('public.hosted_tours_issuance_grant') IS NOT NULL AS hosted_tours_issuance_schema \gset
\if :hosted_tours_issuance_schema
REVOKE ALL ON public.hosted_tours_issuance_grant FROM :"runtime_role";
REVOKE EXECUTE ON FUNCTION public.provision_hosted_tours_issuance_grant(integer,text),
  public.revoke_hosted_tours_issuance_grant(integer,text) FROM :"runtime_role";
GRANT EXECUTE ON FUNCTION public.inspect_hosted_tours_issuance(uuid,uuid,uuid,text,text,integer,text),
  public.issue_hosted_tours_opportunity(uuid,integer,uuid,uuid,uuid,uuid,integer,text,text,integer,text),
  public.read_hosted_tours_opportunities(uuid,uuid,text,text,integer,text) TO :"runtime_role";
\endif

SELECT to_regclass('public.hosted_tours_quotation_capability') IS NOT NULL AS hosted_tours_quotation_schema \gset
\if :hosted_tours_quotation_schema
REVOKE ALL ON public.hosted_tours_quotation_capability, public.hosted_tours_quote_exception_grant,
  public.consumer_package_publication_event FROM :"runtime_role";
GRANT EXECUTE ON FUNCTION public.read_hosted_tours_package_quotation(uuid,uuid,text,text,integer,text,boolean),
  public.write_hosted_tours_package_quotation(uuid,uuid,text,text,integer,text,text,integer,integer,jsonb,boolean),
  public.read_hosted_tours_package_offer(uuid,uuid,integer,text,text,integer,text),
  public.hosted_tours_quote_exception_actor(text,integer),
  public.hosted_tours_package_exception(uuid,integer,text,text,integer,text,text,boolean) TO :"runtime_role";
\endif

SELECT to_regclass('public.hosted_tours_package_response_request') IS NOT NULL AS hosted_tours_traveller_response_schema \gset
\if :hosted_tours_traveller_response_schema
REVOKE ALL ON public.hosted_tours_package_response_request, public.hosted_tours_package_response_outcome FROM :"runtime_role";
GRANT EXECUTE ON FUNCTION public.discover_hosted_tours_package_offers(uuid,integer,text,text,integer,text),
  public.traveller_hosted_tours_package_response(uuid,integer,uuid,integer,text,text,integer,text,text),
  public.supplier_hosted_tours_package_response(uuid,uuid,integer,text,text,integer,text,text,jsonb) TO :"runtime_role";
\endif
