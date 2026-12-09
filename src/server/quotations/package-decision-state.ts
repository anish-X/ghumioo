import "server-only";
import type { PoolClient } from "pg";
import type { ServiceDateRange } from "@/features/quotations/acceptance";

export type PackageResponse = {
  outcome: "confirmed" | "declined" | null;
  schedules: Record<string, ServiceDateRange> | null;
  requestedAt: Date;
  respondedAt: Date | null;
  validUntil: Date | null;
  authorityLive: boolean;
};

export async function packageResponse(client: PoolClient, opportunity: string, version: number) {
  const { rows: [response] } = await client.query<PackageResponse>(
    `SELECT r.outcome, r.schedules, c.requested_at AS "requestedAt", r.responded_at AS "respondedAt",
       r.valid_until AS "validUntil", EXISTS (
         SELECT 1 FROM consumer_package_quotation h
         JOIN organization_membership m ON (m.organization_id,m.user_id)=(h.organization_id,r.actor_id)
         JOIN "user" u ON u.id=m.user_id
         WHERE h.opportunity_id=c.opportunity_id AND u.status='active' AND u."emailVerified"
           AND m.status='active' AND m.role IN ('owner','admin')
           AND (u.decision_auth_generation,m.decision_auth_generation)=(r.actor_generation,r.membership_generation)
       ) AS "authorityLive"
     FROM consumer_package_reconfirmation c LEFT JOIN consumer_package_reconfirmation_response r USING(opportunity_id,version)
     WHERE (c.opportunity_id,c.version)=($1,$2)`, [opportunity,version],
  );
  return response;
}

type PackagePointer = { opportunity: string; reference: string; version: number };

export async function packageAward(client: PoolClient, requestId: string) {
  const { rows: [award] } = await client.query<PackagePointer & { acceptedAt: Date }>(
    `SELECT a.opportunity_id AS opportunity,h.public_reference AS reference,a.version,a.accepted_at AS "acceptedAt"
     FROM consumer_package_acceptance a JOIN consumer_package_quotation h USING(opportunity_id) WHERE a.request_id=$1`, [requestId],
  );
  return award;
}

export async function packageSelection(client: PoolClient, requestId: string, revision: number) {
  const { rows: [selection] } = await client.query<PackagePointer>(
    `SELECT s.opportunity_id AS opportunity,h.public_reference AS reference,s.version
     FROM consumer_package_selection s JOIN consumer_package_quotation h USING(opportunity_id)
     WHERE (s.request_id,s.request_revision)=($1,$2)`, [requestId,revision],
  );
  return selection;
}

