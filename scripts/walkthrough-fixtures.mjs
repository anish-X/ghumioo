// Synthetic state for the isolated owner walkthrough only.
import { Pool } from "pg";
import { approveFixtureSupplier } from "../tests/support/opportunities.ts";
import { isolatedTestDatabase } from "../tests/support/test-database.ts";
import { database } from "@/server/database/connection";
import { runGeographicMatch } from "@/server/geographic-matching/matcher";
import { realWorldMatchingMode } from "@/server/geographic-matching/policy";

const app = isolatedTestDatabase(process.env.DATABASE_URL);
if (app.pathname !== "/ghumioo_walkthrough_test" || process.env.VERCEL || process.env.GHUMIOO_LOCAL_DEMO !== "false" ||
    realWorldMatchingMode() !== "automatic") throw new Error("Use the initialized local walkthrough.");

async function prepare() {
  const owner = isolatedTestDatabase(process.env.MIGRATION_DATABASE_URL);
  if (owner.host !== app.host || owner.pathname !== app.pathname || owner.username === app.username) {
    throw new Error("Use the walkthrough migration role.");
  }
  const pool = new Pool({ connectionString: owner.href });
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock(634101)");
    const verified = async (email) => {
      const { rows: [user] } = await client.query(`SELECT u.id FROM "user" u JOIN user_contact c ON c.user_id=u.id
        WHERE u.email=$1 AND u."emailVerified" AND u.status='active' AND c.phone_verified_at IS NOT NULL`, [email]);
      if (!user) throw new Error("Register and verify " + email + " in its own browser profile first.");
      return user.id;
    };
    const operator = await verified("operator@example.test");
    const supplier = await verified("supplier-owner@example.test");
    const { rows: [existing] } = await client.query(`SELECT o.id FROM organization o JOIN organization_membership m
      ON m.organization_id=o.id WHERE m.user_id=$1 AND m.role='owner' AND o.display_name='Walkthrough Hotel'`, [supplier]);
    const org = existing?.id ?? await approveFixtureSupplier(pool, supplier, "Walkthrough Hotel",
      [{ category: "hotels-stays", destinations: ["pokhara"] }]);
    await client.query("BEGIN");
    await client.query("INSERT INTO platform_administrator(user_id) VALUES ($1) ON CONFLICT DO NOTHING", [operator]);
    await client.query(`INSERT INTO notification_operator(user_id,auth_generation,can_inspect,can_resolve_ambiguous)
      SELECT id,decision_auth_generation,true,false FROM "user" WHERE id=$1 ON CONFLICT DO NOTHING`, [operator]);
    const { rowCount } = await client.query("SELECT 1 FROM supplier_operating_location WHERE organization_id=$1", [org]);
    if (!rowCount) {
      await client.query(`UPDATE geographic_place SET retired_at=clock_timestamp()
        WHERE place_key='pokhara' AND retired_at IS NULL AND verified_at IS NOT NULL`);
      const { rows: [place] } = await client.query(`INSERT INTO geographic_place(place_key,revision,locality,province,district,
        latitude,longitude,precision_metres,provenance,verification_status,accuracy_basis,is_broad_centroid,reviewed_by,verified_at,review_notes)
        SELECT 'pokhara',coalesce(max(revision),0)+1,'Pokhara','Gandaki','Kaski',28.26689,83.96851,100,
        'operator-verified-nepal-reference','verified','operator_field_verification',false,$1,clock_timestamp(),
        'Synthetic walkthrough reference. No field verification or licensing evidence.'
        FROM geographic_place WHERE place_key='pokhara' RETURNING revision`, [operator]);
      const { rows: [branch] } = await client.query(`INSERT INTO supplier_operating_location(organization_id,revision,place_key,
        place_revision,branch_name,business_address,latitude,longitude,coordinate_precision_metres,coordinate_source,
        location_provenance,status,submitted_by,submitted_at,created_by)
        VALUES ($1,1,'pokhara',$2,'Walkthrough branch','Synthetic address',28.26689,83.96851,15,'map_selection',
        'supplier-submitted-reviewed','submitted',$3,clock_timestamp(),$3) RETURNING id`, [org, place.revision, supplier]);
      await client.query(`INSERT INTO supplier_operating_scope(location_id,category_id,locality_keys,unit_capacity,party_capacity,
        capabilities,approved_at) VALUES ($1,'hotels-stays',ARRAY['pokhara'],10,20,ARRAY['subtype:Hotel'],clock_timestamp())`, [branch.id]);
      await client.query(`UPDATE supplier_operating_location SET status='approved',approved_at=clock_timestamp(),
        reviewed_by=$2,reviewed_at=clock_timestamp() WHERE id=$1`, [branch.id, operator]);
    }
    await client.query(`INSERT INTO consumer_demo_payment_policy(category_id,mode,version,status,effective_from,window_minutes)
      VALUES ('hotels-stays','full',1,'active',clock_timestamp(),30)
      ON CONFLICT (category_id,organization_id,mode,version) DO NOTHING`);
    await client.query("COMMIT");
    console.log("Synthetic supplier workspace: /supplier/" + org + "/notifications");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release(true);
    await pool.end();
  }
}

if (process.argv[2] === "prepare") await prepare();
else if (process.argv[2] === "match") {
  try {
    let batches = 0;
    while (batches < 50 && await runGeographicMatch()) batches++;
    console.log("Walkthrough matching batches processed:", batches);
  } finally {
    await database().end();
  }
} else throw new Error("Choose prepare or match.");
