-- Up Migration
CREATE TABLE consumer_demo_payment_policy (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id text NOT NULL CHECK (consumer_quote_category(category_id)),
  organization_id uuid REFERENCES organization(id),
  mode text NOT NULL CHECK (mode IN ('full','percentage','fixed')),
  version integer NOT NULL CHECK (version > 0),
  status text NOT NULL CHECK (status IN ('draft','active','retired')),
  effective_from timestamptz NOT NULL,
  effective_until timestamptz CHECK (effective_until > effective_from),
  basis_points integer,
  fixed_minor bigint,
  window_minutes integer NOT NULL CHECK (window_minutes BETWEEN 1 AND 1440),
  CHECK ((mode='full' AND basis_points IS NULL AND fixed_minor IS NULL) OR
    (mode='percentage' AND basis_points IS NOT NULL AND basis_points BETWEEN 1 AND 9999 AND fixed_minor IS NULL) OR
    (mode='fixed' AND basis_points IS NULL AND fixed_minor IS NOT NULL AND fixed_minor BETWEEN 1 AND 99999999999)),
  UNIQUE NULLS NOT DISTINCT (category_id,organization_id,mode,version),
  UNIQUE NULLS NOT DISTINCT (category_id,organization_id,mode,effective_from)
);

-- Latest effective entry wins for each mode. A supplier-specific entry takes
-- precedence for its own mode. A retired or expired winner suppresses that mode.
CREATE FUNCTION consumer_demo_payment_options(category text, supplier uuid, total bigint, at_time timestamptz)
RETURNS TABLE(policy_id uuid, version integer, mode text, basis_points integer, fixed_minor bigint,
  required_minor bigint, balance_minor bigint, effective_until timestamptz, window_minutes integer)
LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $$
  WITH policies AS (
    SELECT DISTINCT ON (p.mode) p.*
    FROM public.consumer_demo_payment_policy p
    WHERE p.category_id=category AND (p.organization_id IS NULL OR p.organization_id=supplier)
      AND p.status<>'draft' AND p.effective_from<=at_time
    ORDER BY p.mode, (p.organization_id IS NOT NULL) DESC, p.effective_from DESC
  ), amounts AS (
    SELECT p.*, CASE p.mode
      WHEN 'full' THEN total
      WHEN 'fixed' THEN p.fixed_minor
      ELSE (total * p.basis_points + 5000) / 10000
    END AS due
    FROM policies p WHERE p.status='active' AND (p.effective_until IS NULL OR p.effective_until>at_time)
      AND total BETWEEN 1 AND 100000000000
  )
  SELECT id,version,mode,basis_points,fixed_minor,due,total-due,effective_until,window_minutes
    FROM amounts WHERE due>0 AND (mode='full' OR due<total)
$$;
REVOKE EXECUTE ON FUNCTION consumer_demo_payment_options(text,uuid,bigint,timestamptz) FROM PUBLIC;

-- The saved checkout and its payment order are one immutable record in this
-- milestone. Previewing checkout does not write financial state.
CREATE TABLE consumer_checkout_order (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  command_id uuid NOT NULL,
  customer_id text NOT NULL,
  request_id uuid NOT NULL,
  request_revision integer NOT NULL,
  selection jsonb NOT NULL CHECK (jsonb_typeof(selection)='array'),
  currency text NOT NULL DEFAULT 'NPR' CHECK (currency='NPR'),
  total_minor bigint NOT NULL CHECK (total_minor BETWEEN 1 AND 400000000000),
  required_minor bigint NOT NULL CHECK (required_minor BETWEEN 1 AND total_minor),
  balance_minor bigint GENERATED ALWAYS AS (total_minor-required_minor) STORED,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at>created_at),
  UNIQUE (customer_id,command_id),
  FOREIGN KEY (request_id,customer_id) REFERENCES travel_request(id,customer_id),
  FOREIGN KEY (request_id,request_revision) REFERENCES travel_request_revision(request_id,revision)
);
CREATE INDEX consumer_checkout_history ON consumer_checkout_order(request_id,customer_id,created_at DESC);
CREATE INDEX consumer_checkout_review_queue ON consumer_checkout_order(created_at DESC,id);

CREATE TABLE consumer_checkout_item (
  order_id uuid NOT NULL REFERENCES consumer_checkout_order(id),
  choice_id uuid NOT NULL REFERENCES consumer_offer_acceptance(choice_id),
  service_line_id uuid NOT NULL,
  category_id text NOT NULL CHECK (consumer_quote_category(category_id)),
  organization_id uuid NOT NULL,
  offer_id uuid NOT NULL,
  offer_version integer NOT NULL,
  source_quotation_id uuid NOT NULL,
  schedule jsonb NOT NULL,
  terms jsonb NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL CHECK (end_date>=start_date),
  offer_expires_at timestamptz NOT NULL,
  accepted_at timestamptz NOT NULL,
  quantity integer NOT NULL CHECK (quantity>0),
  unit_minor bigint NOT NULL,
  charge_minor bigint NOT NULL,
  policy_id uuid NOT NULL REFERENCES consumer_demo_payment_policy(id),
  policy_version integer NOT NULL,
  policy_terms jsonb NOT NULL,
  total_minor bigint NOT NULL CHECK (total_minor BETWEEN 1 AND 100000000000),
  required_minor bigint NOT NULL CHECK (required_minor BETWEEN 1 AND total_minor),
  balance_minor bigint GENERATED ALWAYS AS (total_minor-required_minor) STORED,
  PRIMARY KEY (order_id,choice_id),
  UNIQUE (order_id,service_line_id),
  UNIQUE (order_id,choice_id,service_line_id),
  FOREIGN KEY (offer_id,offer_version,service_line_id,source_quotation_id)
    REFERENCES anonymous_offer_version(offer_id,version,service_line_id,source_quotation_id),
  FOREIGN KEY (source_quotation_id,service_line_id,organization_id)
    REFERENCES supplier_quotation(id,service_line_id,organization_id)
);

-- One claim per exact service line protects the first payment obligation.
-- Expired, uninitiated claims can be removed. Financial history is immutable.
CREATE TABLE consumer_checkout_claim (
  service_line_id uuid PRIMARY KEY,
  order_id uuid NOT NULL,
  choice_id uuid NOT NULL,
  FOREIGN KEY (order_id,choice_id,service_line_id)
    REFERENCES consumer_checkout_item(order_id,choice_id,service_line_id)
);
CREATE INDEX consumer_checkout_claim_order ON consumer_checkout_claim(order_id);

CREATE TABLE consumer_checkout_staff (
  user_id text PRIMARY KEY REFERENCES "user"(id),
  auth_generation integer NOT NULL,
  revoked_at timestamptz
);

CREATE FUNCTION prevent_consumer_checkout_rewrite() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Checkout terms are append-only' USING ERRCODE='42501';
END
$$;
CREATE TRIGGER immutable_checkout_order BEFORE UPDATE OR DELETE OR TRUNCATE ON consumer_checkout_order
  FOR EACH STATEMENT EXECUTE FUNCTION prevent_consumer_checkout_rewrite();
CREATE TRIGGER immutable_checkout_item BEFORE UPDATE OR DELETE OR TRUNCATE ON consumer_checkout_item
  FOR EACH STATEMENT EXECUTE FUNCTION prevent_consumer_checkout_rewrite();
CREATE TRIGGER immutable_demo_policy BEFORE UPDATE OR DELETE OR TRUNCATE ON consumer_demo_payment_policy
  FOR EACH STATEMENT EXECUTE FUNCTION prevent_consumer_checkout_rewrite();
REVOKE EXECUTE ON FUNCTION prevent_consumer_checkout_rewrite() FROM PUBLIC;

-- Called only from the authenticated checkout transaction, after its full
-- quotation, consent, availability and session recheck. Derive all stored
-- terms and money from the database again. No writable prices or statuses.
CREATE FUNCTION save_consumer_demo_checkout(p_customer text, p_request uuid, p_revision integer, p_command uuid,
  p_choices uuid[], p_policies uuid[])
RETURNS TABLE(order_id uuid, result text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  requested jsonb;
  previous_order public.consumer_checkout_order%ROWTYPE;
  current_time_at_lock timestamptz;
  new_id uuid;
BEGIN
  IF current_database() <> 'ghumioo_demo' AND right(current_database(),5) <> '_test' THEN
    RAISE EXCEPTION 'Synthetic checkout database required' USING ERRCODE='42501';
  END IF;
  IF cardinality(p_choices) NOT BETWEEN 1 AND 4 OR cardinality(p_choices) IS DISTINCT FROM cardinality(p_policies)
    OR array_position(p_choices,NULL) IS NOT NULL OR array_position(p_policies,NULL) IS NOT NULL THEN
    RETURN QUERY SELECT NULL::uuid,'invalid';
    RETURN;
  END IF;
  PERFORM 1 FROM public.travel_request q JOIN public."user" u ON u.id=q.customer_id
    WHERE q.id=p_request AND q.customer_id=p_customer AND q.revision=p_revision AND q.status='submitted'
      AND u.status='active' AND u."emailVerified" FOR UPDATE OF q;
  IF NOT FOUND THEN
    RETURN QUERY SELECT NULL::uuid,'invalid';
    RETURN;
  END IF;
  current_time_at_lock := clock_timestamp();
  SELECT jsonb_agg(jsonb_build_array(x.choice,x.policy) ORDER BY x.choice) INTO requested
    FROM unnest(p_choices,p_policies) x(choice,policy);
  SELECT o.* INTO previous_order FROM public.consumer_checkout_order o
    WHERE o.customer_id=p_customer AND o.command_id=p_command;
  IF FOUND THEN
    IF previous_order.request_id=p_request AND previous_order.request_revision=p_revision AND previous_order.selection=requested THEN
      RETURN QUERY SELECT previous_order.id,'existing';
    ELSE
      RETURN QUERY SELECT NULL::uuid,'invalid';
    END IF;
    RETURN;
  END IF;
  DELETE FROM public.consumer_checkout_claim claim USING public.consumer_checkout_order o
    WHERE claim.order_id=o.id AND o.request_id=p_request AND o.expires_at<=current_time_at_lock;

  SELECT o.* INTO previous_order FROM public.consumer_checkout_order o
    JOIN public.consumer_checkout_claim claim ON claim.order_id=o.id
    JOIN public.consumer_offer_choice c ON c.service_line_id=claim.service_line_id
    WHERE o.request_id=p_request AND o.customer_id=p_customer AND c.id=ANY(p_choices)
    ORDER BY (o.selection=requested) DESC,o.created_at DESC,o.id LIMIT 1;
  IF FOUND THEN
    RETURN QUERY SELECT previous_order.id,CASE WHEN previous_order.selection=requested THEN 'existing' ELSE 'overlap' END;
    RETURN;
  END IF;

  WITH terms AS (
    SELECT c.*,a.start_date,a.end_date,a.accepted_at,p.policy_id,p.version AS policy_version,p.mode,p.basis_points,p.fixed_minor,
      p.required_minor,p.window_minutes,p.effective_until,
      LEAST(c.valid_until,p.effective_until,current_time_at_lock+make_interval(mins=>p.window_minutes),
        a.start_date::timestamp AT TIME ZONE 'Asia/Kathmandu') AS checkout_expiry
    FROM unnest(p_choices,p_policies) selected(choice,policy)
    JOIN public.consumer_offer_choice c ON c.id=selected.choice
    JOIN public.consumer_offer_acceptance a ON a.choice_id=c.id
    JOIN LATERAL public.consumer_demo_payment_options(c.category_id,c.organization_id,c.total_minor,current_time_at_lock) p
      ON p.policy_id=selected.policy
    WHERE (c.customer_id,c.request_id,c.request_revision)=(p_customer,p_request,p_revision) AND c.closed_at IS NULL
      AND c.valid_until>current_time_at_lock
      AND a.start_date>(current_time_at_lock AT TIME ZONE 'Asia/Kathmandu')::date
      AND NOT EXISTS (SELECT FROM public.supplier_quotation_revision v WHERE v.quotation_id=c.source_quotation_id AND v.version>c.offer_version)
  ), saved AS (
    INSERT INTO public.consumer_checkout_order (customer_id,request_id,request_revision,command_id,selection,total_minor,required_minor,created_at,expires_at)
    SELECT p_customer,p_request,p_revision,p_command,requested,sum(total_minor),sum(required_minor),current_time_at_lock,min(checkout_expiry)
      FROM terms HAVING count(*)=cardinality(p_choices) AND count(DISTINCT id)=cardinality(p_choices)
    RETURNING id
  ), items AS (
    INSERT INTO public.consumer_checkout_item (order_id,choice_id,service_line_id,category_id,organization_id,offer_id,offer_version,
      source_quotation_id,schedule,terms,start_date,end_date,offer_expires_at,accepted_at,quantity,unit_minor,charge_minor,
      policy_id,policy_version,policy_terms,total_minor,required_minor)
    SELECT saved.id,t.id,t.service_line_id,t.category_id,t.organization_id,t.offer_id,t.offer_version,t.source_quotation_id,
      t.schedule,t.terms,t.start_date,t.end_date,t.valid_until,t.accepted_at,t.quantity,t.unit_minor,t.charge_minor,
      t.policy_id,t.policy_version,jsonb_build_object('mode',t.mode,'basisPoints',t.basis_points,
        'fixedMinor',t.fixed_minor::text,'windowMinutes',t.window_minutes,'effectiveUntil',t.effective_until),t.total_minor,t.required_minor
    FROM terms t CROSS JOIN saved
    RETURNING consumer_checkout_item.order_id,choice_id,service_line_id
  )
  INSERT INTO public.consumer_checkout_claim (order_id,choice_id,service_line_id)
    SELECT i.order_id,i.choice_id,i.service_line_id FROM items i;
  SELECT o.id INTO new_id FROM public.consumer_checkout_order o WHERE o.customer_id=p_customer AND o.command_id=p_command;
  RETURN QUERY SELECT new_id,CASE WHEN new_id IS NULL THEN 'invalid' ELSE 'created' END;
END
$$;
REVOKE EXECUTE ON FUNCTION save_consumer_demo_checkout(text,uuid,integer,uuid,uuid[],uuid[]) FROM PUBLIC;
