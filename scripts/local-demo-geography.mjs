import { createHash } from "node:crypto";
import { Client } from "pg";
import { provisionDemoCheckout } from "./local-demo-checkout.mjs";

const places = [
  ["kathmandu","Kathmandu","Bagmati","Kathmandu",27.7172,85.3240],
  ["bhaktapur","Bhaktapur","Bagmati","Bhaktapur",27.6710,85.4298],
  ["thamel","Thamel","Bagmati","Kathmandu",27.7150,85.3104],
  ["pokhara","Pokhara","Gandaki","Kaski",28.2096,83.9856],
  ["lakeside","Lakeside","Gandaki","Kaski",28.2137,83.9583],
  ["chitwan","Chitwan","Bagmati","Chitwan",27.5291,84.3542],
  ["bandipur","Bandipur","Gandaki","Tanahun",27.9376,84.4186],
  ["annapurna","Annapurna","Gandaki","Kaski",28.4910,83.8750],
  ["ghandruk","Ghandruk","Gandaki","Kaski",28.3762,83.8052],
  ["bardiya","Bardiya National Park","Lumbini","Bardiya",28.4482,81.2426],
  ["koshi-tappu","Koshi Tappu","Koshi","Sunsari",26.6494,86.9897],
];

const plans = [
  ["transport","kathmandu",[
    ["transport",["kathmandu","pokhara"],8,6,["subtype:Van","subtype:Car","route:One way","route:Return"]],
    ["bus-rentals",["kathmandu","pokhara"],4,28,["subtype:Coach","subtype:Minibus","route:One way","route:Return","route:Multi-day"]],
  ]],
  ["transport","bhaktapur",[
    ["transport",["kathmandu","pokhara"],8,6,["subtype:Van","route:One way"]],
  ]],
  ...["hotel-lakeside","hotel-foothills","hotel-sarangkot"].map(key => [
    key,"pokhara",[["hotels-stays",["pokhara"],24,60,["subtype:Hotel"]]],
  ]),
  ["experiences","pokhara",[
    ["tours-experiences",["pokhara"],null,12,["subtype:Guided sightseeing"]],
    ["attraction-tickets",["pokhara"],null,20,["ticket-authority","subtype:General admission"]],
  ]],
];

export async function provisionDemoGeography(connectionString, fixtureAccounts, refreshOperator = false) {
  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query("BEGIN");
    for (const place of places) await client.query(
      `INSERT INTO geographic_place(place_key,revision,locality,province,district,latitude,longitude,precision_metres,provenance,verified_at)
       VALUES ($1,1,$2,$3,$4,$5,$6,25,'reviewed-synthetic-fixture',statement_timestamp()) ON CONFLICT DO NOTHING`, place,
    );
    for (const [key, place, scopes] of plans) {
      const org = fixtureAccounts.find(account => account.key === key)?.organization;
      if (!org) throw new Error("A reviewed demo organization is missing.");
      const branchId = createHash("sha256").update(`geo-fixture-v1:${org}:${place}`).digest("hex").slice(0,32);
      const { rows: [branch] } = await client.query(
        `WITH location AS (
           INSERT INTO supplier_operating_location(branch_id,revision,organization_id,place_key,place_revision,approved_at)
           VALUES ($1,1,$2,$3,1,statement_timestamp()) ON CONFLICT DO NOTHING RETURNING id
         ) SELECT id FROM location UNION ALL SELECT id FROM supplier_operating_location WHERE branch_id = $1 AND revision = 1 LIMIT 1`,
        [branchId, org, place],
      );
      for (const scope of scopes) await client.query(
        `INSERT INTO supplier_operating_scope(location_id,category_id,locality_keys,unit_capacity,party_capacity,capabilities)
         VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`, [branch.id, ...scope],
      );
    }
    const operator = fixtureAccounts.find(account => account.key === "operator");
    if (!operator?.email.endsWith("@ghumioo.example.test")) throw new Error("The fixture operator is missing.");
    await client.query(
      `INSERT INTO geographic_fixture_operator(user_id,auth_generation)
       SELECT id,decision_auth_generation FROM "user" WHERE email = $1 AND status = 'active' AND "emailVerified"
       ON CONFLICT (user_id) ${refreshOperator ? "DO UPDATE SET auth_generation = excluded.auth_generation" : "DO NOTHING"}`, [operator.email],
    );
    await client.query(
      `INSERT INTO quotation_fixture_staff(user_id,auth_generation,can_read,can_decide,can_suspend)
       SELECT id,decision_auth_generation,true,true,true FROM "user"
       WHERE email = $1 AND status = 'active' AND "emailVerified"
       ON CONFLICT (user_id) DO NOTHING`, [operator.email],
    );
    await client.query(
      `INSERT INTO consumer_acceptance_staff(user_id,auth_generation)
       SELECT id,decision_auth_generation FROM "user" WHERE email=$1 AND status='active' AND "emailVerified"
       ON CONFLICT (user_id) DO NOTHING`, [operator.email],
    );
    await provisionDemoCheckout(client,operator.email);
    await client.query("COMMIT");
    console.log("Reviewed synthetic geographic locations and the fixture operator capability are ready.");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
}
