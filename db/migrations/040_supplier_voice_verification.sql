-- Up Migration

ALTER TABLE phone_verification_challenge
  DROP CONSTRAINT phone_verification_challenge_purpose_check,
  ADD CONSTRAINT phone_verification_challenge_purpose_check
    CHECK (purpose IN ('verify_account_phone', 'verify_phone_change', 'verify_supplier_voice'));

-- A number changed away and later restored must not recover an earlier proof.
CREATE FUNCTION invalidate_supplier_voice_proof_on_number_change() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  UPDATE public.phone_verification_challenge SET status = 'invalidated', updated_at = clock_timestamp()
    WHERE user_id = NEW.user_id AND purpose = 'verify_supplier_voice' AND status = 'active';
  RETURN NEW;
END;
$$;

CREATE TRIGGER invalidate_supplier_voice_proof_on_number_change
  AFTER UPDATE OF phone_e164 ON user_contact FOR EACH ROW
  WHEN (OLD.phone_e164 IS DISTINCT FROM NEW.phone_e164)
  EXECUTE FUNCTION invalidate_supplier_voice_proof_on_number_change();

-- Down Migration
-- Forward-only. Unset the supplier voice pilot configuration to stop issuance and verification.
