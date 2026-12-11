import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import type { CheckoutAmounts, CheckoutOption } from "@/features/checkout/contract";
import { projectionSchema } from "@/features/opportunities/contract";
import type { ChosenOffer } from "@/features/quotations/acceptance";
import { offerSchema } from "@/features/quotations/contract";
import { categories } from "@/config/categories";
import { FoundationError, requireWebAuthnOversightAccess, withActor } from "@/server/auth/authorization";
import { requireVerifiedContacts } from "@/server/auth/contact-authorization";
import { audit } from "@/server/database/audit";
import { foundationConfig } from "@/server/database/environment";
import { requireOpportunityOrigin } from "@/server/opportunities/policy";
import { parse } from "@/server/organizations/policy";
import { fixtureAcceptanceEnabled, lockCheckoutChoices, tripReviewForOwner } from "@/server/quotations/acceptance";

const missing = () => new FoundationError("missing", "This checkout is unavailable.");
const requestId = z.uuid();
const selection = z.array(z.strictObject({ choice: z.uuid(), policy: z.uuid() })).min(1).max(4)
  .refine(items => new Set(items.map(item => item.choice)).size === items.length);
const orderInput = z.strictObject({ request: requestId, command: z.uuid(), items: selection });

export function checkoutEnabled() {
  if (process.env.GHUMIOO_CHECKOUT_FIXTURES === "false" || !fixtureAcceptanceEnabled()) return false;
  const config = foundationConfig();
  return config?.demo === true || (process.env.AUTH_LOCAL_TEST_MODE === "true" && process.env.GHUMIOO_CHECKOUT_FIXTURES === "true" &&
    config?.local === true && ["127.0.0.1", "localhost", "[::1]"].includes(config.database.hostname) && config.database.pathname.endsWith("_test"));
}

async function checkoutOptions(client: PoolClient, request: string, owner: string, choices: string[]) {
  const {rows} = await client.query<CheckoutOption & { choice: string }>(`
    SELECT c.id AS choice,p.policy_id AS id,p.version,p.mode,p.basis_points AS "basisPoints",
      p.required_minor::text AS required,p.balance_minor::text AS balance
    FROM consumer_offer_choice c JOIN consumer_offer_acceptance a ON a.choice_id=c.id
    CROSS JOIN LATERAL consumer_demo_payment_options(c.category_id,c.organization_id,c.total_minor,statement_timestamp()) p
    WHERE (c.request_id,c.customer_id)=($1,$2) AND c.id=ANY($3::uuid[])
    ORDER BY (p.mode='full') DESC,p.mode,p.policy_id`,[request,owner,choices]);
  return Map.groupBy(rows, row => row.choice);
}

type OrderHeader = CheckoutAmounts & {
  id: string; request: string; revision: number; created: Date; expires: Date; expired: boolean; closed: boolean;
};
const orderColumns = `o.id,o.request_id AS request,o.request_revision AS revision,o.created_at AS created,o.expires_at AS expires,
  o.expires_at<=statement_timestamp() AS expired,o.total_minor::text AS total,o.required_minor::text AS required,o.balance_minor::text AS balance,
  EXISTS (SELECT FROM consumer_checkout_closure x WHERE x.order_id=o.id) AS closed`;

export async function tripCheckoutEntry(headers: Headers, request: string, choices: ChosenOffer[]) {
  if (!checkoutEnabled() || !choices.some(choice => choice.acceptedAt)) return null;
  return withActor(headers, async (client, actor, assertCurrent) => {
    const eligible = choices.filter(choice => choice.status === "accepted").map(choice => choice.id);
    const {rows:[entry]} = await client.query<{ ready:boolean; history:boolean }>(`
      SELECT EXISTS (SELECT FROM consumer_offer_choice c JOIN consumer_offer_acceptance a ON a.choice_id=c.id
        CROSS JOIN LATERAL consumer_demo_payment_options(c.category_id,c.organization_id,c.total_minor,statement_timestamp()) p
        WHERE (c.request_id,c.customer_id)=($1,$2) AND c.id=ANY($3::uuid[]) AND c.valid_until>statement_timestamp()
          AND NOT EXISTS (SELECT FROM consumer_checkout_claim claim JOIN consumer_checkout_order o ON o.id=claim.order_id
            WHERE claim.service_line_id=c.service_line_id AND o.expires_at>statement_timestamp())) AS ready,
        EXISTS (SELECT FROM consumer_checkout_order o WHERE (o.request_id,o.customer_id)=($1,$2)) AS history`,[request,actor.id,eligible]);
    await assertCurrent();
    return entry!;
  });
}

export async function readCheckout(headers: Headers, input: unknown) {
  if (!checkoutEnabled()) throw missing();
  const request = parse(requestId,input);
  return withActor(headers, async (client, actor, assertCurrent) => {
    const review = await tripReviewForOwner(client,request,actor.id);
    const accepted = review.choices.filter(choice => choice.acceptedAt);
    const options = await checkoutOptions(client,request,actor.id,accepted.filter(choice => choice.status === "accepted").map(choice => choice.id));
    const { rows: orders } = await client.query<OrderHeader>(`
      SELECT ${orderColumns} FROM consumer_checkout_order o
      WHERE (o.request_id,o.customer_id)=($1,$2) ORDER BY o.created_at DESC,o.id LIMIT 12`, [request,actor.id]);
    const {rows: claims} = await client.query<{choice:string; order:string}>(`
      SELECT c.id AS choice,o.id AS "order" FROM consumer_checkout_claim claim
      JOIN consumer_checkout_order o ON o.id=claim.order_id
      JOIN consumer_offer_choice c ON c.service_line_id=claim.service_line_id
      WHERE (o.request_id,o.customer_id)=($1,$2) AND c.id=ANY($3::uuid[]) AND o.expires_at>statement_timestamp()`,
    [request,actor.id,accepted.map(choice => choice.id)]);
    const existing = new Map(claims.map(row => [row.choice,row.order]));
    await assertCurrent();
    return {
      choices: accepted.map(choice => ({
        choice,
        options: (options.get(choice.id) ?? []).map(({id,version,mode,basisPoints,required,balance}) => ({id,version,mode,basisPoints,required,balance})),
        existing: existing.get(choice.id) ?? null,
      })),
      orders,
    };
  });
}

export async function createCheckoutOrder(headers: Headers, input: unknown) {
  if (!checkoutEnabled()) throw missing();
  requireOpportunityOrigin(headers);
  const {request,command,items} = parse(orderInput,input,"Select the services and payment options you want to review.");
  return withActor(headers, async (client, actor, assertCurrent) => {
    await requireVerifiedContacts(client, actor);
    const ids = items.map(item => item.choice);
    const locked = await lockCheckoutChoices(client,request,actor.id,ids);
    const invalid = locked.choices.filter(choice => choice.status !== "accepted");
    if (invalid.length) {
      const services = invalid.map(choice => categories.find(category => category.id === choice.category)?.name ?? "A selected service").join(", ");
      throw new FoundationError("conflict", `${services} changed or became unavailable. Review your trip and confirm your selection again.`);
    }
    const options = await checkoutOptions(client,request,actor.id,ids);
    const changed = items.filter(({choice,policy}) => !options.get(choice)?.some(option => option.id === policy));
    if (changed.length) {
      const services = locked.choices.filter(choice => changed.some(item => item.choice === choice.id))
        .map(choice => categories.find(category => category.id === choice.category)?.name ?? "A selected service").join(", ");
      throw new FoundationError("conflict", `The payment options for ${services} changed. Refresh checkout and review the amounts again.`);
    }
    await assertCurrent();
    const {rows:[saved]} = await client.query<{id:string | null; result:"invalid" | "created" | "existing" | "overlap"}>(
      `SELECT order_id AS id,result FROM save_consumer_demo_checkout($1,$2,$3,$4,$5::uuid[],$6::uuid[])`,
      [actor.id,request,locked.revision,command,ids,items.map(item => item.policy)],
    );
    await assertCurrent();
    if (!saved?.id) throw new FoundationError("conflict", "Checkout changed while saving. Refresh checkout and review your services again.");
    if (saved.result === "created") await audit(client,actor,{type:"payment_order",action:"created",id:saved.id});
    return {id:saved.id,overlap:saved.result === "overlap"};
  });
}

type OrderItem = CheckoutAmounts & {
  choice: string; category: ChosenOffer["category"]; offer: string; version: number; terms: unknown; schedule: unknown;
  start: string; end: string; quantity: number; unit: string; charge: string; validUntil: Date;
  policyVersion: number; policyTerms: { mode: CheckoutOption["mode"]; basisPoints: number | null };
};

export async function readCheckoutOrder(headers: Headers, requestInput: unknown, orderInput: unknown) {
  if (!checkoutEnabled()) throw missing();
  const request = parse(requestId,requestInput);
  const id = parse(z.uuid(),orderInput);
  return withActor(headers, async (client,actor,assertCurrent) => {
    const {rows:[order]} = await client.query<OrderHeader>(`
      SELECT ${orderColumns} FROM consumer_checkout_order o WHERE (o.id,o.request_id,o.customer_id)=($1,$2,$3)`,
    [id,request,actor.id]);
    if (!order) throw missing();
    const {rows} = await client.query<OrderItem>(`
      SELECT i.choice_id AS choice,i.category_id AS category,i.offer_id AS offer,i.offer_version AS version,i.terms,i.schedule,
        i.start_date::text AS start,i.end_date::text AS "end",i.quantity,i.unit_minor::text AS unit,i.charge_minor::text AS charge,
        i.offer_expires_at AS "validUntil",i.policy_version AS "policyVersion",i.policy_terms AS "policyTerms",
        i.total_minor::text AS total,i.required_minor::text AS required,i.balance_minor::text AS balance
      FROM consumer_checkout_item i WHERE i.order_id=$1 ORDER BY i.category_id,i.choice_id`,[id]);
    const review = order.expired || order.closed ? null : await tripReviewForOwner(client,request,actor.id);
    const items = rows.map(row => {
      const offer = offerSchema.parse(row.terms);
      const scope = projectionSchema.parse(row.schedule);
      const totalMinor = Number(row.total);
      const chargeMinor = Number(row.charge);
      const price = { quantity:row.quantity,unitPriceMinor:Number(row.unit),chargeMinor,subtotalMinor:totalMinor-chargeMinor,totalMinor };
      return {
        ...row,scope,dates:{start:row.start,end:row.end},
        quotation:{id:row.offer,version:row.version,label:`Offer ${row.offer.slice(0,8).toUpperCase()}`,offer,destinations:scope.destinations,
          serviceTime:scope.schedule?.time,validUntil:row.validUntil,price},
        live:review?.choices.some(choice => choice.id === row.choice && choice.status === "accepted") ?? false,
      };
    });
    await assertCurrent();
    return {order,items};
  });
}

export async function closeCheckoutOrder(headers: Headers, requestInput: unknown, orderInput: unknown) {
  if (!checkoutEnabled()) throw missing();
  requireOpportunityOrigin(headers);
  const request = parse(requestId,requestInput);
  const id = parse(z.uuid(),orderInput);
  return withActor(headers, async (client,actor,assertCurrent) => {
    const {rowCount} = await client.query(`
      SELECT 1 FROM consumer_checkout_order WHERE (id,request_id,customer_id)=($1,$2,$3)`,[id,request,actor.id]);
    if (!rowCount) throw missing();
    await assertCurrent();
    const {rows:[result]} = await client.query<{closed:boolean}>(
      "SELECT close_consumer_demo_checkout($1,$2,$3) AS closed",[actor.id,request,id],
    );
    await assertCurrent();
    if (result?.closed) await audit(client,actor,{type:"payment_order",action:"closed",id});
  });
}

export async function checkoutStaff(client: PoolClient, id: string) {
  if (!checkoutEnabled()) return false;
  const {rowCount} = await client.query(`
    SELECT 1 FROM consumer_checkout_staff s JOIN "user" u ON u.id=s.user_id
    WHERE s.user_id=$1 AND s.revoked_at IS NULL AND s.auth_generation=u.decision_auth_generation`,[id]);
  return rowCount === 1;
}

export async function readCheckoutOversight(headers: Headers) {
  if (!checkoutEnabled()) throw missing();
  return withActor(headers, async (client,actor,assertCurrent) => {
    await requireWebAuthnOversightAccess(client, actor);
    if (!await checkoutStaff(client,actor.id)) throw missing();
    const {rows} = await client.query<OrderHeader & { customer:string; items:(CheckoutAmounts & {
      category:ChosenOffer["category"]; version:number; policyVersion:number; mode:CheckoutOption["mode"];
    })[] }>(`
      SELECT ${orderColumns},left(o.customer_id,8) AS customer,items.records AS items
      FROM consumer_checkout_order o
      CROSS JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_object('category',i.category_id,'version',i.offer_version,
          'policyVersion',i.policy_version,'mode',i.policy_terms->>'mode','total',i.total_minor::text,
          'required',i.required_minor::text,'balance',i.balance_minor::text) ORDER BY i.category_id) AS records
        FROM consumer_checkout_item i WHERE i.order_id=o.id
      ) items
      WHERE o.customer_id<>$1 AND NOT EXISTS (
        SELECT FROM organization_membership m
         WHERE m.user_id=$1 AND (
           m.status='active' OR EXISTS (
             SELECT 1 FROM consumer_checkout_item i WHERE i.order_id=o.id AND i.organization_id=m.organization_id
           )
         )
      )
      ORDER BY o.created_at DESC,o.id LIMIT 25`,[actor.id]);
    if (!await checkoutStaff(client,actor.id)) throw missing();
    await assertCurrent();
    await audit(client,actor,{type:"payment_order",action:"read",id:"demo-checkout-queue"});
    return rows;
  });
}
