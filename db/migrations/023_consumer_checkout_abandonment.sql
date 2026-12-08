-- Up Migration
-- Only uninitiated synthetic orders exist in this milestone. Removing their
-- claims releases checkout scope while keeping the original order and amounts.
CREATE TABLE consumer_checkout_closure (
  order_id uuid PRIMARY KEY REFERENCES consumer_checkout_order(id),
  closed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TRIGGER immutable_checkout_closure BEFORE UPDATE OR DELETE OR TRUNCATE ON consumer_checkout_closure
  FOR EACH STATEMENT EXECUTE FUNCTION prevent_consumer_checkout_rewrite();

CREATE FUNCTION close_consumer_demo_checkout(p_customer text,p_request uuid,p_order uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
  inserted boolean;
BEGIN
  IF current_database() <> 'ghumioo_demo' AND right(current_database(),5) <> '_test' THEN
    RAISE EXCEPTION 'Synthetic checkout database required' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM public.travel_request q JOIN public."user" u ON u.id=q.customer_id
    WHERE q.id=p_request AND q.customer_id=p_customer AND u.status='active' AND u."emailVerified" FOR UPDATE OF q;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public.consumer_checkout_closure(order_id)
    SELECT o.id FROM public.consumer_checkout_order o
    WHERE (o.id,o.request_id,o.customer_id)=(p_order,p_request,p_customer) AND o.expires_at>clock_timestamp()
    ON CONFLICT (order_id) DO NOTHING;
  inserted := FOUND;
  IF inserted THEN DELETE FROM public.consumer_checkout_claim claim WHERE claim.order_id=p_order; END IF;
  RETURN inserted;
END
$$;
REVOKE EXECUTE ON FUNCTION close_consumer_demo_checkout(text,uuid,uuid) FROM PUBLIC;
