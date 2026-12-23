-- Up Migration
-- Read only the evidence for one effective, admitted Tours revision. The runtime
-- keeps its insert-only audit grant and cannot provision pilot authority.
CREATE FUNCTION public.hosted_tours_geographic_evidence(
  target_request uuid, target_revision integer, approved_profile text,
  approved_generation integer, approved_fingerprint text, anchor_key text, anchor_revision integer
) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.travel_request q
      JOIN public.travel_request_revision r ON (r.request_id, r.revision) = (q.id, q.revision)
      JOIN public.travel_opportunity_consent c ON (c.request_id, c.revision) = (q.id, q.revision)
      JOIN public.geographic_place p ON (p.place_key, p.revision) = (anchor_key, anchor_revision)
      JOIN public.hosted_tours_pilot_authority a ON a.generation = approved_generation
     WHERE (q.id, q.revision) = (target_request, target_revision)
       AND q.status = 'submitted' AND r.starting_location_id = anchor_key AND r.starting_location = ''
       AND c.policy_version = 'travel-opportunity-package-v1' AND c.granted_by = q.customer_id
       AND c.withdrawn_at IS NULL AND c.expires_at > statement_timestamp()
       AND (SELECT min(public.consumer_line_deadline(q.updated_at, r.departure_date, l.service_schedule))
              FROM public.travel_request_service l WHERE (l.request_id,l.revision) = (q.id,q.revision)) > statement_timestamp()
       AND a.profile_id = approved_profile AND a.configuration_fingerprint = approved_fingerprint AND a.state = 'active'
       AND a.provisioned_at <= c.granted_at
       AND p.verified_at <= c.granted_at AND p.retired_at IS NULL AND p.verification_status = 'verified'
       AND p.reviewed_by IS NOT NULL AND NOT p.is_broad_centroid
       AND p.provenance <> 'reviewed-synthetic-fixture' AND p.accuracy_basis <> 'unknown'
       AND p.precision_metres > 0 AND p.precision_metres <= 1000
       AND (SELECT count(*) = 1 AND bool_and(COALESCE(
              e.actor_id = q.customer_id AND e.organization_id IS NULL AND e.occurred_at >= c.granted_at
              AND e.metadata @> jsonb_build_object(
                'revision', target_revision, 'policy', c.policy_version,
                'pilotProfileId', approved_profile, 'pilotGeneration', approved_generation,
                'anchorKey', anchor_key, 'anchorRevision', anchor_revision,
                'sharingConsent', 'hosted-tours-sharing-v1'), false))
              FROM public.audit_event e
             WHERE e.resource_type = 'opportunity_consent' AND e.action = 'opportunity_consent.granted'
               AND e.resource_id = q.id::text AND e.metadata->'revision' = to_jsonb(target_revision))
  );
$$;

REVOKE ALL ON FUNCTION public.hosted_tours_geographic_evidence(uuid, integer, text, integer, text, text, integer) FROM PUBLIC;

-- Down Migration
DO $$ BEGIN
  RAISE EXCEPTION 'Hosted Tours geographic evidence is forward-only';
END $$;
