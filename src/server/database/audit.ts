import "server-only";
import type { PoolClient } from "pg";
import type { Actor } from "@/server/auth/authorization";

type AuditResource =
  | { type: "organization"; action: "created" | "status_changed" | "supplier_reviewed"; organizationId: string }
  | { type: "invitation"; action: "issued" | "accepted" | "revoked"; organizationId: string }
  | { type: "membership"; action: "role_changed" | "revoked"; organizationId: string }
  | { type: "user"; action: "status_changed"; organizationId?: never }
  | { type: "travel_request"; action: "submitted" | "cancelled" | "revision_started" | "revision_discarded" | "revision_replaced"; organizationId?: never }
  | { type: "supplier_application"; action: "submit" | "begin_review" | "request_corrections" | "approve" | "reject" | "withdraw"; organizationId?: string }
  | { type: "supplier_document"; action: "submitted" | "scanned_clean" | "scanned_blocked" | "scanned_failed" | "opened" | "approved" | "corrections_requested" | "purged"; organizationId?: string }
  | { type: "website_content"; action: "draft_saved" | "published" | "restored"; organizationId?: never }
  | { type: "supplier_listing"; action: "draft_created" | "draft_saved" | "submitted" | "returned" | "published" | "withdrawn"; organizationId: string }
  | { type: "opportunity_consent"; action: "granted" | "withdrawn"; organizationId?: never }
  | { type: "supplier_opportunity"; action: "created" | "revoked"; organizationId: string }
  | { type: "supplier_quotation" | "consumer_package_quotation"; action: "created" | "draft_saved" | "reviewed" | "submitted" | "revised" | "withdrawn"; organizationId: string }
  | { type: "anonymous_offer"; action: "publish" | "hold" | "reject" | "unpublish"; organizationId?: never }
  | { type: "quotation_oversight"; action: "read" | "hold" | "reject" | "release" | "suspend"; organizationId?: never }
  | { type: "offer_acceptance"; action: "chosen" | "availability_requested" | "confirmed" | "declined" | "revision_required" | "accepted" | "cancelled" | "read"; organizationId?: never }
  | { type: "payment_order"; action: "created" | "closed" | "read"; organizationId?: never }
  | { type: "customer_selection"; action: "selected" | "changed" | "removed"; organizationId?: never }
  | { type: "negotiation"; action: "opened" | "message_sent" | "ended" | "permission_withdrawn"; organizationId: string }
  | { type: "operator"; action: "credential_enrolled" | "credential_revoked" | "strong_authentication" | "last_credential_removal_blocked"
    | "totp_enrolled" | "totp_replaced" | "totp_revoked" | "totp_verified" | "totp_recovery_used" | "totp_recovery_regenerated"; organizationId?: never }
  | { type: "geographic_match"; action: "retried"; organizationId?: never }
  | { type: "geographic_place"; action: "verified" | "rejected" | "retired"; organizationId?: never }
  | { type: "supplier_operating_location"; action: "created" | "updated" | "submitted" | "under_review" | "approved" | "changes_requested" | "rejected" | "revoked" | "relocation_declared" | "closed"; organizationId: string }
  | {
      type: "supplier_notification";
      action:
        | "ambiguous_resolved"
        | "org_sms_toggled"
        | "sms_consent_authorized"
        | "sms_consent_withdrawn"
        | "primary_sms_designated"
        | "primary_sms_removed"
        | "preferences_updated"
        | "operations_inspected";
      organizationId?: string;
    }
  | { type: "phone_verification"; action: "number_updated" | "otp_requested" | "otp_failed" | "verified" | "change_requested" | "change_cancelled" | "replaced" | "voice_requested" | "voice_failed" | "voice_verified"; organizationId?: never }
  | { type: "platform"; action: "directory_read"; organizationId?: never };

export async function audit(
  client: PoolClient, actor: Actor, event: AuditResource & { id: string; metadata?: Record<string, string | number> },
) {
  await client.query(
    `INSERT INTO audit_event (actor_id, action, resource_type, resource_id, organization_id, metadata)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [actor.id, `${event.type}.${event.action}`, event.type, event.id, event.organizationId ?? null, event.metadata ?? {}],
  );
}
