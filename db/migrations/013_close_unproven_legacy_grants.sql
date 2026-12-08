-- Up Migration
-- Generation zero alone cannot attest to authorization before migration 010.
-- Apply the conservative cutover check to legacy grants once. Future profile
-- edits leave generation-bound grants alone unless authorization changes.
UPDATE supplier_opportunity g SET customer_auth_generation = NULL
FROM travel_request q JOIN "user" u ON u.id = q.customer_id
WHERE q.id = g.request_id AND g.customer_auth_generation = 0
  AND u."updatedAt" > g.created_at
  AND g.created_at < (SELECT run_on FROM ghumioo_migrations WHERE name = '012_anonymous_offers');

-- Down Migration
-- Forward-only. Ambiguous legacy grants remain closed.
