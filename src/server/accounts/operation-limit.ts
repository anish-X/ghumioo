import "server-only";
import type { PoolClient } from "pg";
import { FoundationError } from "@/server/auth/authorization";

type AccountOperation = "issue_invitation" | "accept_invitation" | "travel_request_create" | "travel_request_save" | "travel_request_submit"
  | "supplier_application_create" | "supplier_application_save" | "supplier_application_submit" | "supplier_application_review"
  | "opportunity_consent" | "opportunity_grant" | "opportunity_revoke" | "supplier_quotation_write" | "customer_selection_write" | "anonymous_offer_review"
  | "supplier_listing_draft_write";

export async function limitAccountOperation(client: PoolClient, customer: string, operation: AccountOperation, max: number, feedback: string) {
  const result = await client.query(
    `INSERT INTO account_operation_limit (user_id, operation, window_start, attempts)
     VALUES ($1, $2, clock_timestamp(), 1)
     ON CONFLICT (user_id, operation) DO UPDATE SET
       attempts = CASE WHEN account_operation_limit.window_start <= clock_timestamp() - interval '1 minute'
         THEN 1 ELSE account_operation_limit.attempts + 1 END,
       window_start = CASE WHEN account_operation_limit.window_start <= clock_timestamp() - interval '1 minute'
         THEN clock_timestamp() ELSE account_operation_limit.window_start END
     WHERE account_operation_limit.attempts < $3 OR account_operation_limit.window_start <= clock_timestamp() - interval '1 minute'`,
    [customer, operation, max],
  );
  if (!result.rowCount) throw new FoundationError("limited", feedback);
}
