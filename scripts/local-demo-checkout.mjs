// Synthetic, versioned policies for the persistent loopback demo only.
// To change an effective policy, append a new version with a new effective time.
const examplePolicies = [
  ["hotels-stays","full",null,null],
  ["hotels-stays","percentage",2500,null],
  ["transport","percentage",3000,null],
  ["transport","full",null,null],
  ["bus-rentals","fixed",null,100000],
  ["bus-rentals","full",null,null],
  ["tours-experiences","full",null,null],
];

export async function provisionDemoCheckout(client, operatorEmail) {
  const {rows:[database]} = await client.query("SELECT current_database() AS name");
  if (database.name !== "ghumioo_demo" || !operatorEmail.endsWith("@ghumioo.example.test")) {
    throw new Error("Checkout fixture policies require the persistent local demo.");
  }
  await client.query(`
    INSERT INTO consumer_demo_payment_policy(category_id,mode,basis_points,fixed_minor,version,status,effective_from,window_minutes)
    SELECT category,mode,points,fixed,1,'active','2026-01-01T00:00:00Z',30
    FROM jsonb_to_recordset($1::jsonb) AS policy(category text,mode text,points int,fixed bigint)
    ON CONFLICT (category_id,organization_id,mode,version) DO NOTHING`,
  [JSON.stringify(examplePolicies.map(([category,mode,points,fixed]) => ({category,mode,points,fixed})))]);
  await client.query(`
    INSERT INTO consumer_checkout_staff(user_id,auth_generation)
    SELECT id,decision_auth_generation FROM "user" WHERE email=$1 AND status='active' AND "emailVerified"
    ON CONFLICT (user_id) DO NOTHING`,[operatorEmail]);
}
