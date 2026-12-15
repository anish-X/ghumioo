-- Apply as the migration owner in the disposable rehearsal only. Supply existing
-- dedicated logins using psql -v otp_app=... -v otp_worker=... -v otp_pause=....
GRANT USAGE ON SCHEMA public TO :"otp_worker", :"otp_pause";
GRANT EXECUTE ON FUNCTION public.phone_otp_rehearsal_recipient(uuid,text,text),
  public.phone_otp_rehearsal_enqueue(uuid,uuid,uuid,bytea) TO :"otp_app";
GRANT EXECUTE ON FUNCTION public.phone_otp_rehearsal_claim(uuid), public.phone_otp_rehearsal_admit(uuid,uuid,uuid),
  public.phone_otp_rehearsal_receipt(uuid,uuid,uuid,text,text), public.phone_otp_rehearsal_recover(uuid) TO :"otp_worker";
GRANT EXECUTE ON FUNCTION public.phone_otp_rehearsal_pause(uuid) TO :"otp_pause";
