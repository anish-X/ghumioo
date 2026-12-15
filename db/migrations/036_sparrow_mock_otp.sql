-- Keep 035's local-only domain, reservations and existing Aakash evidence.
ALTER TABLE phone_otp_dispatch_job
  ADD COLUMN mock_provider text NOT NULL DEFAULT 'aakash' CHECK (mock_provider IN ('aakash', 'sparrow')),
  ADD UNIQUE (id, fence, mock_provider),
  DROP CONSTRAINT phone_otp_dispatch_job_reason_check,
  ADD CONSTRAINT phone_otp_dispatch_job_reason_check CHECK (reason IN (
    'expired', 'challenge_closed', 'stale_identity', 'invalid_payload', 'recipient_not_authorized',
    'budget_exhausted', 'claim_lost', 'queued', 'authentication', 'insufficient_credits',
    'invalid_destination', 'explicit_rejection', 'timeout', 'connection_lost', 'unrecognized_response',
    'ip_restricted', 'account_unavailable', 'invalid_sender', 'throttled'
  ));

ALTER TABLE phone_otp_dispatch_receipt
  ADD COLUMN mock_provider text NOT NULL DEFAULT 'aakash',
  DROP CONSTRAINT phone_otp_dispatch_receipt_job_id_fence_fkey,
  DROP CONSTRAINT phone_otp_dispatch_receipt_check,
  ADD FOREIGN KEY (job_id, fence, mock_provider) REFERENCES phone_otp_dispatch_job (id, fence, mock_provider),
  ADD CONSTRAINT phone_otp_dispatch_receipt_provider_evidence CHECK (
    (outcome = 'accepted' AND code = 'queued' AND (
      (mock_provider = 'aakash' AND provider_message_id IS NOT NULL AND reported_credits IS NOT NULL
        AND reported_credits = 1 AND network IS NOT NULL)
      OR (mock_provider = 'sparrow' AND provider_message_id IS NULL AND reported_credits IS NULL AND network IS NULL)
    ))
    OR (provider_message_id IS NULL AND reported_credits IS NULL AND network IS NULL AND (
      (outcome = 'rejected' AND (
        code IN ('authentication', 'insufficient_credits', 'invalid_destination', 'explicit_rejection')
        OR (mock_provider = 'sparrow' AND code IN ('ip_restricted', 'account_unavailable', 'invalid_sender'))
      ))
      OR (outcome = 'ambiguous' AND (
        code IN ('timeout', 'connection_lost', 'unrecognized_response')
        OR (mock_provider = 'sparrow' AND code = 'throttled')
      ))
    ))
  );

CREATE FUNCTION protect_phone_otp_mock_provider() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'OTP mock provider is immutable' USING ERRCODE = '23514';
END;
$$;
REVOKE ALL ON FUNCTION protect_phone_otp_mock_provider() FROM PUBLIC;
CREATE TRIGGER enforce_phone_otp_mock_provider
  BEFORE UPDATE OF mock_provider ON phone_otp_dispatch_job
  FOR EACH ROW WHEN (OLD.mock_provider IS DISTINCT FROM NEW.mock_provider)
  EXECUTE FUNCTION protect_phone_otp_mock_provider();
