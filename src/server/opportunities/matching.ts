import "server-only";
import type { PoolClient } from "pg";
import { declaredUnitCapacity, evaluateSupplier, type OpportunityCategory } from "@/features/opportunities/contract";

type Candidate = {
  id: string; name: string; active: boolean; verified: boolean; commerciallyEligible: boolean;
  hasAuthorizedRecipient: boolean; approvedCategory: boolean; profiles: unknown; applicationId: string | null; applicationRevision: number | null;
};
type RequestedLine = { category: OpportunityCategory; destinations: Parameters<typeof evaluateSupplier>[2]; quantity: number };
export type EligibilityFilter = "" | "eligible" | "ineligible";

export const hasAuthorizedOpportunityRecipient = `EXISTS (
  SELECT 1 FROM organization_membership m JOIN "user" u ON u.id = m.user_id
  WHERE m.organization_id = o.id AND m.status = 'active' AND m.role IN ('owner', 'admin')
    AND u.status = 'active' AND u."emailVerified"
)`;

const supplierScope = `
  FROM organization o JOIN supplier_profile s ON s.organization_id = o.id
  LEFT JOIN supplier_application a ON a.organization_id = o.id AND a.status = 'approved'
  LEFT JOIN supplier_application_event e ON e.application_id = a.id AND e.action = 'approve' AND e.version = a.version
  LEFT JOIN supplier_application_revision r ON (r.application_id, r.revision) = (e.application_id, e.revision)
  LEFT JOIN supplier_application_scope c ON (c.application_id, c.revision, c.kind, c.value) =
    (r.application_id, r.revision, 'category', $1)`;
const columns = `o.id, o.display_name AS name, o.status = 'active' AS active,
  s.verification_status = 'verified' AS verified, s.eligibility_status = 'eligible' AS "commerciallyEligible",
  ${hasAuthorizedOpportunityRecipient} AS "hasAuthorizedRecipient",
  c.application_id IS NOT NULL AS "approvedCategory", r.content->'profiles' AS profiles,
  r.application_id AS "applicationId", r.revision AS "applicationRevision"`;
export const matchingPageSize = 20;

function evaluateCandidate(candidate: Candidate, line: RequestedLine) {
  return {
    ...evaluateSupplier(candidate, line.category, line.destinations, line.quantity),
    id: candidate.id, name: candidate.name, declaredCapacity: declaredUnitCapacity(candidate.profiles, line.category),
  };
}

export async function supplierCandidates(
  client: PoolClient, line: RequestedLine, offset: number, search: string, filter: EligibilityFilter,
) {
  const page: ReturnType<typeof evaluateCandidate>[] = [];
  const chunkSize = filter ? 100 : matchingPageSize + 1;
  let remaining = filter ? offset : 0;
  let after: Pick<Candidate, "id" | "name"> | undefined;
  do {
    // Read bounded chunks so pagination applies to the shared eligibility policy.
    // Database filtering by category and search happens before evaluating candidates.
    const { rows }: { rows: Candidate[] } = await client.query<Candidate>(
      `SELECT ${columns} ${supplierScope}
       WHERE c.application_id IS NOT NULL AND ($2 = '' OR strpos(lower(o.display_name), lower($2)) > 0)
         AND ($3::uuid IS NULL OR (o.display_name, o.id) > ($4::text, $3))
       ORDER BY o.display_name, o.id LIMIT $5 OFFSET $6`,
      [line.category, search, after?.id ?? null, after?.name ?? "", chunkSize, filter ? 0 : offset],
    );
    for (const supplier of rows) {
      const result = evaluateCandidate(supplier, line);
      if (filter && result.eligible !== (filter === "eligible")) continue;
      if (remaining > 0) remaining--;
      else page.push(result);
      if (page.length > matchingPageSize) return page;
    }
    after = rows.length === chunkSize ? rows.at(-1) : undefined;
  } while (filter && after);
  return page;
}

export async function supplierMatch(client: PoolClient, id: string, line: RequestedLine, requireRecipient = true, cutoff?: Date) {
  const { rows: [supplier] } = await client.query<Candidate>(
    `SELECT ${columns} ${supplierScope} WHERE o.id = $2 AND ($3::timestamptz IS NULL OR (o.created_at <= $3 AND e.occurred_at <= $3))`, [line.category, id, cutoff ?? null],
  );
  if (!supplier) return null;
  return { ...evaluateCandidate(requireRecipient ? supplier : { ...supplier, hasAuthorizedRecipient: true }, line), applicationId: supplier.applicationId, applicationRevision: supplier.applicationRevision };
}
