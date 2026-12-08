import "server-only";
import { FoundationError, withActor } from "@/server/auth/authorization";
import { listOrganizations } from "@/server/organizations/memberships";
import { organizationContext, organizationId, type EligibilityStatus, type VerificationStatus } from "@/server/organizations/policy";
import { applicationRevision } from "./applications";

export async function listSupplierWorkspaces(headers: Headers) {
  return (await listOrganizations(headers)).filter(({ type }) => type === "supplier");
}

export function readSupplierWorkspace(headers: Headers, value: unknown) {
  return withActor(headers, async (client, actor) => {
    const id = organizationId(value);
    const { org, role } = await organizationContext(client, actor, id, "read");
    if (org.type !== "supplier") throw new FoundationError("missing", "This supplier workspace is unavailable.");
    const { rows: [profile] } = await client.query<{
      businessName: string; verification: VerificationStatus; eligibility: EligibilityStatus;
      applicationId: string | null; revision: number | null;
    }>(
      `SELECT p.business_name AS "businessName", p.verification_status AS verification, p.eligibility_status AS eligibility,
        a.id AS "applicationId", a.revision FROM supplier_profile p
        LEFT JOIN supplier_application a ON a.organization_id = p.organization_id WHERE p.organization_id = $1`, [id],
    );
    if (!profile) throw new FoundationError("missing", "This supplier workspace is unavailable.");
    const data = profile.applicationId && profile.revision ? await applicationRevision(client, profile.applicationId, profile.revision) : null;
    const details = data ? {
      tradingName: data.tradingName, businessType: data.businessType, description: data.description,
      website: data.website, businessEmail: data.contactEmail, businessPhone: data.phone, businessAddress: data.address,
      categories: data.categories, destinations: data.destinations, coverage: data.coverage, capability: data.capability, capacity: data.capacity,
      profiles: data.profiles,
    } : null;

    return { org, role, businessName: profile.businessName, verification: profile.verification, eligibility: profile.eligibility, details };
  });
}
