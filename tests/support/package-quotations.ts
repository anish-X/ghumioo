import type { Pool } from "pg";
import type { OpportunityCategory } from "../../src/features/opportunities/contract";
import { approveFixtureSupplier, submittedFixture } from "./opportunities";

export const packageFixtureFlags = {
  GHUMIOO_GEO_FIXTURES:"automatic", GHUMIOO_PACKAGE_FIXTURES:"true",
  GHUMIOO_AUTO_QUOTATION_FIXTURES:"true",
};

export async function preparePackageReviewer(db: Pool, reviewer: string) {
  await db.query("INSERT INTO platform_administrator(user_id) VALUES ($1)",[reviewer]);
  await db.query(`INSERT INTO geographic_fixture_operator(user_id,auth_generation)
    SELECT id,decision_auth_generation FROM "user" WHERE id=$1`,[reviewer]);
  await db.query(`INSERT INTO quotation_fixture_staff(user_id,auth_generation,can_read)
    SELECT id,decision_auth_generation,true FROM "user" WHERE id=$1`,[reviewer]);
  await db.query(`INSERT INTO geographic_place(place_key,revision,locality,latitude,longitude,precision_metres,provenance,verified_at)
    VALUES ('kathmandu',1,'Kathmandu',27.7172,85.324,1,'reviewed-synthetic-fixture',statement_timestamp()),
      ('pokhara',1,'Pokhara',28.2096,83.9856,1,'reviewed-synthetic-fixture',statement_timestamp()) ON CONFLICT DO NOTHING`);
}

export async function packageAgency(db: Pool, user: string, reviewer: string, name: string, categories: OpportunityCategory[], qualified = true) {
  const organization = await approveFixtureSupplier(db,user,name,categories.map(category => ({
    category,destinations:["kathmandu","pokhara"],
  })));
  if (qualified) await db.query(`INSERT INTO consumer_package_provider
    (organization_id,application_id,application_revision,categories,approved_by)
    SELECT $1,id,revision,$2,$3 FROM supplier_application WHERE organization_id=$1`,[organization,categories,reviewer]);
  const { rows: [branch] } = await db.query<{ id: string }>(
    `INSERT INTO supplier_operating_location(organization_id,revision,place_key,place_revision,approved_at)
      VALUES ($1,1,'kathmandu',1,statement_timestamp()) RETURNING id`,[organization],
  );
  await db.query(`INSERT INTO supplier_operating_scope(location_id,category_id,locality_keys,unit_capacity,party_capacity,capabilities)
    SELECT $1,unnest($2::text[]),ARRAY['kathmandu','pokhara'],30,30,ARRAY['facilities:Breakfast']`,[branch!.id,categories]);
  return organization;
}

export async function packageRequest(db: Pool, user: string, categories: OpportunityCategory[], flexible = false) {
  const id = await submittedFixture(db,user,categories.map(category => ({ category,quantity:category === "tours-experiences" ? 6 : 1 })),{ exact:true });
  await db.query(`UPDATE travel_request_service SET
    matching_location=jsonb_build_object('known',CASE WHEN category_id IN ('hotels-stays','tours-experiences') THEN 'pokhara' ELSE 'kathmandu' END,'custom',''),
    service_schedule=CASE WHEN category_id='hotels-stays'
        THEN '{"dates":{"mode":"exact","start":"2099-08-11","end":"2099-08-13"},"party":{"adults":2,"children":1}}'::jsonb
      WHEN $2 AND category_id='tours-experiences' THEN '{"dates":{"mode":"flexible","durationDays":2}}'::jsonb
      ELSE '{"dates":{"mode":"exact","start":"2099-08-10","end":"","time":"08:30"}}'::jsonb END,
    attributes=CASE WHEN category_id='hotels-stays' THEN '{"facilities":["Breakfast"]}'::jsonb ELSE '{}'::jsonb END
    WHERE request_id=$1`,[id,flexible]);
  return id;
}

export async function packageGrants(db: Pool, id: string) {
  return (await db.query<{ id: string; organization: string }>(
    `SELECT id,organization_id AS organization FROM supplier_opportunity
      WHERE request_id=$1 AND policy_version='travel-opportunity-package-v1' ORDER BY organization_id`,[id],
  )).rows;
}

export async function retirePackageFixtureBranches(db: Pool, organizations: string[]) {
  if (!organizations.length) return;
  await db.query("UPDATE supplier_operating_location SET revoked_at=coalesce(revoked_at,clock_timestamp()) WHERE organization_id=ANY($1::uuid[])",[organizations]);
}
