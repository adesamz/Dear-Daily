-- Cultured — transactional commerce functions.
-- Every money calculation the customer pays for happens here, server-side, in integer minor units.

create or replace function public.lagos_today() returns date
language sql stable as $$ select (now() at time zone 'Africa/Lagos')::date $$;

create or replace function public.lagos_now_time() returns time
language sql stable as $$ select (now() at time zone 'Africa/Lagos')::time $$;

-- ---------------------------------------------------------------------------
-- Demand expansion: standard items, fixed bundles and pick-N bundles -> tracked variants.
-- ---------------------------------------------------------------------------
create or replace function public.items_demand(p_items jsonb)
returns table (variant_id uuid, quantity bigint)
language sql stable security definer set search_path = public as $$
  with items as (
    select (e ->> 'variant_id')::uuid as vid, (e ->> 'quantity')::int as qty, coalesce(e -> 'options', '{}'::jsonb) as opts
      from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) e
  ), expanded as (
    select i.vid as vid, i.qty::bigint as q
      from items i join public.product_variants v on v.id = i.vid join public.products p on p.id = v.product_id
     where p.product_type = 'standard'
    union all
    select bc.variant_id, (bc.quantity * i.qty)::bigint
      from items i join public.product_variants v on v.id = i.vid join public.products p on p.id = v.product_id
      join public.bundle_components bc on bc.bundle_product_id = p.id
     where p.product_type = 'bundle' and coalesce(p.bundle_config ->> 'mode', 'fixed') = 'fixed'
    union all
    select (s ->> 'variant_id')::uuid, ((s ->> 'quantity')::int * i.qty)::bigint
      from items i join public.product_variants v on v.id = i.vid join public.products p on p.id = v.product_id
      cross join lateral jsonb_array_elements(coalesce(i.opts -> 'selections', '[]'::jsonb)) s
     where p.product_type = 'bundle' and p.bundle_config ->> 'mode' = 'pick'
  )
  select e.vid, sum(e.q)::bigint
    from expanded e join public.product_variants v on v.id = e.vid
   where v.track_inventory
   group by e.vid
$$;

-- ---------------------------------------------------------------------------
-- price_cart: authoritative quote. Never trusts client prices.
-- p_items: [{variant_id, quantity, options?: {selections: [{variant_id, quantity}]}}]
-- p_fulfilment: {method: 'delivery'|'pickup', zone_id?, pickup_location_id?}
-- ---------------------------------------------------------------------------
create or replace function public.price_cart(
  p_items jsonb, p_coupon_code text default null, p_fulfilment jsonb default '{}'::jsonb,
  p_email text default null, p_user_id uuid default null
) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_item jsonb;
  v_lines jsonb := '[]'::jsonb;
  v_errors jsonb := '[]'::jsonb;
  v_subtotal bigint := 0;
  v_discount bigint := 0;
  v_fee bigint;
  v_tax bigint := 0;
  v_tax_included bigint := 0;
  v_qty int;
  v_rec record;
  v_cfg jsonb;
  v_sel jsonb;
  v_sel_total int;
  v_coupon public.coupons;
  v_coupon_out jsonb;
  v_coupon_err text;
  v_eligible bigint := 0;
  v_free_delivery boolean := false;
  v_method text := coalesce(p_fulfilment ->> 'method', 'delivery');
  v_zone public.delivery_zones;
  v_cold boolean := false;
  v_threshold bigint;
  v_remaining bigint;
  v_tax_cfg jsonb := coalesce(public.setting('tax'), '{}'::jsonb);
  v_d record;
  v_avail int;
  v_used int;
  v_after_discount bigint;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    return jsonb_build_object('lines', '[]'::jsonb, 'errors', jsonb_build_array(jsonb_build_object('code', 'EMPTY_CART')),
                              'subtotal_minor', 0, 'discount_minor', 0, 'delivery_fee_minor', null, 'tax_minor', 0, 'total_minor', 0, 'currency', 'NGN');
  end if;
  if jsonb_array_length(p_items) > 60 then
    raise exception 'CART_TOO_LARGE';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    begin
      v_qty := (v_item ->> 'quantity')::int;
    exception when others then
      v_qty := null;
    end;
    select v.id as variant_id, v.name as variant_name, v.sku, v.price_minor, v.compare_at_price_minor, v.is_active as v_active,
           v.currency, p.id as product_id, p.name as product_name, p.slug, p.status, p.category_id, p.product_type,
           p.bundle_config, p.min_order_qty, p.max_order_qty, p.requires_cold_chain, p.araf_eligible,
           (select pi.url from public.product_images pi where pi.product_id = p.id order by pi.is_featured desc, pi.position limit 1) as image_url
      into v_rec
      from public.product_variants v join public.products p on p.id = v.product_id
     where v.id = (v_item ->> 'variant_id')::uuid;

    if not found or v_rec.status <> 'active' or not v_rec.v_active then
      v_errors := v_errors || jsonb_build_object('code', 'UNAVAILABLE', 'variant_id', v_item ->> 'variant_id');
      continue;
    end if;
    if v_qty is null or v_qty < 1 or v_qty > 999 then
      v_errors := v_errors || jsonb_build_object('code', 'INVALID_QUANTITY', 'variant_id', v_rec.variant_id);
      continue;
    end if;
    if v_qty < v_rec.min_order_qty then
      v_errors := v_errors || jsonb_build_object('code', 'BELOW_MIN_QTY', 'variant_id', v_rec.variant_id, 'min', v_rec.min_order_qty);
    end if;
    if v_rec.max_order_qty is not null and v_qty > v_rec.max_order_qty then
      v_errors := v_errors || jsonb_build_object('code', 'ABOVE_MAX_QTY', 'variant_id', v_rec.variant_id, 'max', v_rec.max_order_qty);
    end if;

    -- pick-N bundle validation
    if v_rec.product_type = 'bundle' and v_rec.bundle_config ->> 'mode' = 'pick' then
      v_cfg := v_rec.bundle_config;
      v_sel := coalesce(v_item -> 'options' -> 'selections', '[]'::jsonb);
      select coalesce(sum((s ->> 'quantity')::int), 0) into v_sel_total from jsonb_array_elements(v_sel) s;
      if v_sel_total <> (v_cfg ->> 'pick_count')::int then
        v_errors := v_errors || jsonb_build_object('code', 'BUNDLE_SELECTION_INVALID', 'variant_id', v_rec.variant_id,
                                                   'required', (v_cfg ->> 'pick_count')::int);
      elsif exists (
        select 1 from jsonb_array_elements(v_sel) s
         where (s ->> 'quantity')::int < 1
            or not exists (
              select 1 from public.product_variants sv join public.products sp on sp.id = sv.product_id
               where sv.id = (s ->> 'variant_id')::uuid and sv.is_active and sp.status = 'active' and sp.product_type = 'standard'
                 and ((v_cfg -> 'eligible_variant_ids') is null or (v_cfg -> 'eligible_variant_ids') ? sv.id::text)
                 and ((v_cfg ->> 'eligible_category_id') is null or sp.category_id = (v_cfg ->> 'eligible_category_id')::uuid))) then
        v_errors := v_errors || jsonb_build_object('code', 'BUNDLE_SELECTION_INVALID', 'variant_id', v_rec.variant_id);
      end if;
    end if;

    if v_rec.requires_cold_chain then v_cold := true; end if;
    v_subtotal := v_subtotal + v_rec.price_minor * v_qty;
    v_lines := v_lines || jsonb_build_object(
      'variant_id', v_rec.variant_id, 'product_id', v_rec.product_id, 'category_id', v_rec.category_id,
      'product_name', v_rec.product_name, 'product_slug', v_rec.slug, 'variant_name', v_rec.variant_name, 'sku', v_rec.sku,
      'image_url', v_rec.image_url, 'unit_price_minor', v_rec.price_minor, 'compare_at_price_minor', v_rec.compare_at_price_minor,
      'quantity', v_qty, 'line_total_minor', v_rec.price_minor * v_qty,
      'on_sale', v_rec.compare_at_price_minor is not null, 'options', coalesce(v_item -> 'options', '{}'::jsonb),
      'requires_cold_chain', v_rec.requires_cold_chain, 'araf_eligible', v_rec.araf_eligible);
  end loop;

  -- stock availability (aggregated demand across all items, including bundle components)
  for v_d in select * from public.items_demand(p_items) loop
    v_avail := public.sellable_qty(v_d.variant_id);
    if v_avail < v_d.quantity then
      v_errors := v_errors || jsonb_build_object('code', 'INSUFFICIENT_STOCK', 'variant_id', v_d.variant_id, 'available', v_avail);
    end if;
  end loop;

  -- coupon
  if nullif(trim(coalesce(p_coupon_code, '')), '') is not null then
    select * into v_coupon from public.coupons where code = trim(p_coupon_code)::extensions.citext;
    if not found or not v_coupon.is_active then
      v_coupon_err := 'COUPON_NOT_FOUND';
    elsif v_coupon.starts_at is not null and now() < v_coupon.starts_at then
      v_coupon_err := 'COUPON_NOT_STARTED';
    elsif v_coupon.ends_at is not null and now() >= v_coupon.ends_at then
      v_coupon_err := 'COUPON_EXPIRED';
    elsif v_coupon.usage_limit is not null and v_coupon.times_used >= v_coupon.usage_limit then
      v_coupon_err := 'COUPON_EXHAUSTED';
    else
      if v_coupon.per_customer_limit is not null and (p_email is not null or p_user_id is not null) then
        select count(*) into v_used from public.coupon_redemptions cr
          left join public.orders o on o.id = cr.order_id
         where cr.coupon_id = v_coupon.id
           and (cr.email = p_email::extensions.citext or (p_user_id is not null and o.user_id = p_user_id));
        if v_used >= v_coupon.per_customer_limit then v_coupon_err := 'COUPON_LIMIT_REACHED'; end if;
      end if;
      if v_coupon_err is null and v_coupon.first_order_only then
        if p_email is null and p_user_id is null then
          v_coupon_err := 'COUPON_REQUIRES_EMAIL';
        elsif exists (select 1 from public.orders o
                       where o.payment_status in ('paid', 'partially_refunded', 'refunded')
                         and (o.email = p_email::extensions.citext or (p_user_id is not null and o.user_id = p_user_id))) then
          v_coupon_err := 'COUPON_FIRST_ORDER_ONLY';
        end if;
      end if;
      if v_coupon_err is null then
        select coalesce(sum((l ->> 'line_total_minor')::bigint), 0) into v_eligible
          from jsonb_array_elements(v_lines) l
         where (cardinality(v_coupon.eligible_product_ids) = 0 and cardinality(v_coupon.eligible_category_ids) = 0
                or (l ->> 'product_id')::uuid = any (v_coupon.eligible_product_ids)
                or (l ->> 'category_id')::uuid = any (v_coupon.eligible_category_ids))
           and (v_coupon.applies_to_sale_items or not (l ->> 'on_sale')::boolean);
        if v_eligible = 0 then
          v_coupon_err := 'COUPON_NOT_APPLICABLE';
        elsif v_subtotal < v_coupon.min_subtotal_minor then
          v_coupon_err := 'COUPON_MIN_SPEND';
        elsif v_coupon.discount_type = 'percentage' then
          v_discount := floor(v_eligible * v_coupon.value / 10000.0)::bigint;
        elsif v_coupon.discount_type = 'fixed' then
          v_discount := least(v_coupon.value, v_eligible);
        else
          v_free_delivery := true;
        end if;
        if v_coupon.max_discount_minor is not null then
          v_discount := least(v_discount, v_coupon.max_discount_minor);
        end if;
      end if;
    end if;
    if v_coupon_err is not null then v_discount := 0; v_free_delivery := false; end if;
    v_coupon_out := jsonb_build_object('code', upper(trim(p_coupon_code)), 'valid', v_coupon_err is null, 'error', v_coupon_err,
                                       'discount_type', case when v_coupon_err is null then v_coupon.discount_type end,
                                       'discount_minor', v_discount, 'free_delivery', v_free_delivery,
                                       'description', case when v_coupon_err is null then v_coupon.description end);
  end if;

  v_after_discount := v_subtotal - v_discount;

  -- delivery
  if v_method = 'pickup' then
    if not exists (select 1 from public.inventory_locations where id = (p_fulfilment ->> 'pickup_location_id')::uuid and is_active and is_pickup_point) then
      v_errors := v_errors || jsonb_build_object('code', 'PICKUP_UNAVAILABLE');
    end if;
    v_fee := 0;
  elsif (p_fulfilment ->> 'zone_id') is not null then
    select * into v_zone from public.delivery_zones where id = (p_fulfilment ->> 'zone_id')::uuid and is_active;
    if not found then
      v_errors := v_errors || jsonb_build_object('code', 'ZONE_UNAVAILABLE');
    else
      if v_cold and not v_zone.supports_cold_chain then
        v_errors := v_errors || jsonb_build_object('code', 'COLD_CHAIN_UNAVAILABLE');
      end if;
      if v_after_discount < v_zone.min_order_minor then
        v_errors := v_errors || jsonb_build_object('code', 'BELOW_ZONE_MINIMUM', 'min_order_minor', v_zone.min_order_minor);
      end if;
      v_threshold := v_zone.free_delivery_threshold_minor;
      v_fee := v_zone.fee_minor;
      if v_threshold is not null and v_after_discount >= v_threshold then v_fee := 0; end if;
      if v_free_delivery then v_fee := 0; end if;
      if v_threshold is not null then v_remaining := greatest(0, v_threshold - v_after_discount); end if;
    end if;
  end if;

  -- tax
  if coalesce((v_tax_cfg ->> 'enabled')::boolean, false) then
    if coalesce((v_tax_cfg ->> 'inclusive')::boolean, true) then
      v_tax_included := floor(v_after_discount * (v_tax_cfg ->> 'rate_bp')::bigint / (10000.0 + (v_tax_cfg ->> 'rate_bp')::bigint))::bigint;
    else
      v_tax := floor(v_after_discount * (v_tax_cfg ->> 'rate_bp')::bigint / 10000.0)::bigint;
    end if;
  end if;

  return jsonb_build_object(
    'currency', 'NGN', 'lines', v_lines, 'errors', v_errors, 'coupon', v_coupon_out,
    'subtotal_minor', v_subtotal, 'discount_minor', v_discount,
    'delivery_fee_minor', v_fee, 'tax_minor', v_tax, 'tax_included_minor', v_tax_included,
    'tax_label', v_tax_cfg ->> 'label',
    'total_minor', v_after_discount + coalesce(v_fee, 0) + v_tax,
    'free_delivery_threshold_minor', v_threshold, 'free_delivery_remaining_minor', v_remaining,
    'requires_cold_chain', v_cold);
end $$;

-- ---------------------------------------------------------------------------
-- Stock reservation (FEFO) and release
-- ---------------------------------------------------------------------------
create or replace function public.reserve_order_stock(p_order_id uuid, p_expires_at timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_items jsonb;
  v_d record;
  v_b record;
  v_need bigint;
  v_take int;
  v_min_shelf int := coalesce((public.setting('commerce') ->> 'min_shelf_life_days')::int, 1);
begin
  select jsonb_agg(jsonb_build_object('variant_id', variant_id, 'quantity', quantity, 'options', options))
    into v_items from public.order_items where order_id = p_order_id;

  -- deterministic variant order avoids deadlocks between concurrent checkouts
  for v_d in select * from public.items_demand(v_items) order by variant_id loop
    v_need := v_d.quantity;
    for v_b in
      select b.id, b.qty_available
        from public.inventory_batches b
        join public.inventory_locations l on l.id = b.location_id and l.is_active
       where b.variant_id = v_d.variant_id
         and b.quality_status = 'released'
         and b.qty_available > 0
         and (b.expires_on is null or b.expires_on >= public.lagos_today() + v_min_shelf)
       order by b.expires_on nulls last, b.received_on, b.created_at
       for update of b
    loop
      exit when v_need <= 0;
      v_take := least(v_need, v_b.qty_available);
      update public.inventory_batches
         set qty_available = qty_available - v_take, qty_reserved = qty_reserved + v_take
       where id = v_b.id;
      insert into public.stock_reservations (order_id, batch_id, variant_id, quantity, expires_at)
      values (p_order_id, v_b.id, v_d.variant_id, v_take, p_expires_at);
      insert into public.inventory_movements (batch_id, variant_id, movement_type, quantity, reference_type, reference_id, actor_id)
      values (v_b.id, v_d.variant_id, 'reserve', v_take, 'order', p_order_id::text, auth.uid());
      v_need := v_need - v_take;
    end loop;
    if v_need > 0 then
      raise exception 'INSUFFICIENT_STOCK: %', v_d.variant_id using errcode = 'P0001';
    end if;
  end loop;
end $$;

create or replace function public.release_order_reservations(p_order_id uuid, p_reason text)
returns int language plpgsql security definer set search_path = public as $$
declare
  r record;
  n int := 0;
begin
  for r in select * from public.stock_reservations where order_id = p_order_id and status = 'active' order by batch_id for update loop
    update public.inventory_batches
       set qty_reserved = qty_reserved - r.quantity, qty_available = qty_available + r.quantity
     where id = r.batch_id;
    update public.stock_reservations set status = 'released', updated_at = now() where id = r.id;
    insert into public.inventory_movements (batch_id, variant_id, movement_type, quantity, reference_type, reference_id, reason, actor_id)
    values (r.batch_id, r.variant_id, 'release', r.quantity, 'order', p_order_id::text, p_reason, auth.uid());
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.commit_order_reservations(p_order_id uuid)
returns int language plpgsql security definer set search_path = public as $$
declare
  r record;
  n int := 0;
begin
  for r in select * from public.stock_reservations where order_id = p_order_id and status = 'active' order by batch_id for update loop
    update public.inventory_batches
       set qty_reserved = qty_reserved - r.quantity, qty_sold = qty_sold + r.quantity
     where id = r.batch_id;
    update public.stock_reservations set status = 'committed', updated_at = now() where id = r.id;
    insert into public.inventory_movements (batch_id, variant_id, movement_type, quantity, reference_type, reference_id, actor_id)
    values (r.batch_id, r.variant_id, 'sale', r.quantity, 'order', p_order_id::text, auth.uid());
    n := n + 1;
  end loop;
  return n;
end $$;

-- Return committed (sold) stock to its batch when an order is cancelled before dispatch.
create or replace function public.return_committed_stock(p_order_id uuid, p_reason text)
returns int language plpgsql security definer set search_path = public as $$
declare
  r record;
  n int := 0;
begin
  for r in select sr.*, b.expires_on from public.stock_reservations sr join public.inventory_batches b on b.id = sr.batch_id
            where sr.order_id = p_order_id and sr.status = 'committed' order by sr.batch_id for update of sr loop
    if r.expires_on is null or r.expires_on >= public.lagos_today() then
      update public.inventory_batches set qty_sold = qty_sold - r.quantity, qty_available = qty_available + r.quantity where id = r.batch_id;
    else
      update public.inventory_batches set qty_sold = qty_sold - r.quantity, qty_expired = qty_expired + r.quantity where id = r.batch_id;
    end if;
    update public.stock_reservations set status = 'returned', updated_at = now() where id = r.id;
    insert into public.inventory_movements (batch_id, variant_id, movement_type, quantity, reference_type, reference_id, reason, actor_id)
    values (r.batch_id, r.variant_id, 'return', r.quantity, 'order', p_order_id::text, p_reason, auth.uid());
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------------------
-- Notifications helper
-- ---------------------------------------------------------------------------
create or replace function public.queue_order_notification(p_order_id uuid, p_template text, p_extra jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  v_payload jsonb;
  v_admin text := public.setting('notifications') ->> 'admin_email';
  t record;
begin
  select * into o from public.orders where id = p_order_id;
  if not found then return; end if;
  v_payload := jsonb_build_object('order_number', o.order_number, 'first_name', split_part(o.full_name, ' ', 1),
                                  'total_minor', o.total_minor, 'tracking_token', o.tracking_token) || coalesce(p_extra, '{}'::jsonb);
  for t in select * from public.notification_templates where key = p_template and is_active loop
    if t.audience = 'admin' then
      if v_admin is not null and t.channel = 'email' then
        insert into public.notification_events (template_key, channel, recipient, order_id, payload)
        values (t.key, t.channel, v_admin, o.id, v_payload);
      end if;
    elsif t.channel = 'email' then
      insert into public.notification_events (template_key, channel, recipient, user_id, order_id, payload)
      values (t.key, 'email', o.email, o.user_id, o.id, v_payload);
    elsif t.channel in ('sms', 'whatsapp') and o.phone is not null then
      insert into public.notification_events (template_key, channel, recipient, user_id, order_id, payload)
      values (t.key, t.channel, o.phone, o.user_id, o.id, v_payload);
    end if;
  end loop;
  if o.user_id is not null and exists (select 1 from public.notification_templates where key = p_template and audience = 'customer') then
    insert into public.notification_events (template_key, channel, recipient, user_id, order_id, payload, status)
    values (p_template, 'in_app', o.user_id::text, o.user_id, o.id, v_payload, 'sent');
  end if;
end $$;

create or replace function public.queue_admin_alert(p_template text, p_payload jsonb, p_order_id uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_admin text := public.setting('notifications') ->> 'admin_email';
begin
  if v_admin is null then return; end if;
  insert into public.notification_events (template_key, channel, recipient, order_id, payload)
  select p_template, 'email', v_admin, p_order_id, p_payload
   where exists (select 1 from public.notification_templates where key = p_template and channel = 'email' and is_active);
end $$;

-- ---------------------------------------------------------------------------
-- place_order: idempotent, atomic order creation + stock reservation.
-- ---------------------------------------------------------------------------
create or replace function public.place_order(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_key text := p ->> 'idempotency_key';
  v_existing public.orders;
  v_quote jsonb;
  v_customer jsonb := coalesce(p -> 'customer', '{}'::jsonb);
  v_ful jsonb := coalesce(p -> 'fulfilment', '{}'::jsonb);
  v_method text := coalesce(v_ful ->> 'method', 'delivery');
  v_user uuid := nullif(p ->> 'user_id', '')::uuid;
  v_email text := lower(trim(v_customer ->> 'email'));
  v_phone text := regexp_replace(coalesce(v_customer ->> 'phone', ''), '[\s()-]', '', 'g');
  v_name text := trim(v_customer ->> 'full_name');
  v_provider public.payment_providers;
  v_zone public.delivery_zones;
  v_slot public.delivery_slots;
  v_date date := nullif(v_ful ->> 'delivery_date', '')::date;
  v_customer_id uuid;
  v_order_id uuid;
  v_order_number text;
  v_expires timestamptz;
  v_minutes int;
  v_count int;
  v_araf jsonb;
  v_line jsonb;
  v_min_lead int;
  v_env text := coalesce(p ->> 'environment', 'test');
begin
  if v_key is null or length(v_key) < 16 then raise exception 'IDEMPOTENCY_KEY_REQUIRED'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_key, 0));
  select * into v_existing from public.orders where idempotency_key = v_key;
  if found then
    return jsonb_build_object('order_id', v_existing.id, 'order_number', v_existing.order_number,
                              'tracking_token', v_existing.tracking_token, 'total_minor', v_existing.total_minor, 'existing', true);
  end if;

  if v_name is null or length(v_name) < 2 or length(v_name) > 120 then raise exception 'INVALID_NAME'; end if;
  if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'INVALID_EMAIL'; end if;
  if v_phone ~ '^234' then v_phone := '+' || v_phone; end if;
  if v_phone ~ '^0[789][01]\d{8}$' then v_phone := '+234' || substr(v_phone, 2); end if;
  if v_phone !~ '^\+234[789][01]\d{8}$' then raise exception 'INVALID_PHONE'; end if;

  select * into v_provider from public.payment_providers where id = p ->> 'payment_method' and is_enabled;
  if not found then raise exception 'PAYMENT_METHOD_UNAVAILABLE'; end if;

  v_quote := public.price_cart(p -> 'items', p ->> 'coupon_code', v_ful, v_email, v_user);
  if jsonb_array_length(v_quote -> 'errors') > 0 then
    raise exception 'CART_INVALID: %', (v_quote -> 'errors')::text;
  end if;
  if (v_quote -> 'coupon') is not null and not (v_quote -> 'coupon' ->> 'valid')::boolean then
    raise exception 'COUPON_INVALID: %', v_quote -> 'coupon' ->> 'error';
  end if;
  if v_provider.min_order_minor is not null and (v_quote ->> 'total_minor')::bigint < v_provider.min_order_minor then
    raise exception 'PAYMENT_METHOD_MIN_ORDER';
  end if;
  if v_provider.max_order_minor is not null and (v_quote ->> 'total_minor')::bigint > v_provider.max_order_minor then
    raise exception 'PAYMENT_METHOD_MAX_ORDER';
  end if;

  if v_method = 'delivery' then
    if (v_ful ->> 'zone_id') is null then raise exception 'DELIVERY_ZONE_REQUIRED'; end if;
    select * into v_zone from public.delivery_zones where id = (v_ful ->> 'zone_id')::uuid;
    if coalesce(trim(v_ful -> 'address' ->> 'street'), '') = '' or coalesce(trim(v_ful -> 'address' ->> 'city'), '') = ''
       or coalesce(trim(v_ful -> 'address' ->> 'state'), '') = '' then
      raise exception 'ADDRESS_REQUIRED';
    end if;
    if v_date is not null then
      v_min_lead := case when v_zone.same_day_available and (v_zone.same_day_cutoff is null or public.lagos_now_time() < v_zone.same_day_cutoff)
                         then 0 else greatest(v_zone.lead_days, 1) end;
      if v_date < public.lagos_today() + v_min_lead then raise exception 'DELIVERY_DATE_UNAVAILABLE'; end if;
      if v_date > public.lagos_today() + 30 then raise exception 'DELIVERY_DATE_TOO_FAR'; end if;
      if v_zone.daily_capacity is not null then
        select count(*) into v_count from public.orders
         where delivery_zone_id = v_zone.id and delivery_date = v_date and fulfilment_status <> 'cancelled';
        if v_count >= v_zone.daily_capacity then raise exception 'DELIVERY_DATE_FULL'; end if;
      end if;
    elsif exists (select 1 from public.delivery_slots s where s.is_active and (s.zone_id is null or s.zone_id = v_zone.id)) then
      raise exception 'DELIVERY_DATE_REQUIRED';
    end if;
    if (v_ful ->> 'slot_id') is not null then
      if v_date is null then raise exception 'DELIVERY_DATE_REQUIRED'; end if;
      select * into v_slot from public.delivery_slots
       where id = (v_ful ->> 'slot_id')::uuid and is_active and (zone_id is null or zone_id = v_zone.id);
      if not found then raise exception 'DELIVERY_SLOT_UNAVAILABLE'; end if;
      if not (extract(dow from v_date)::int = any (v_slot.days_of_week)) then raise exception 'DELIVERY_SLOT_UNAVAILABLE'; end if;
      if v_date = public.lagos_today() and public.lagos_now_time() + make_interval(mins => v_slot.cutoff_minutes) > v_slot.start_time then
        raise exception 'DELIVERY_SLOT_CUTOFF_PASSED';
      end if;
      if v_slot.capacity is not null then
        select count(*) into v_count from public.orders
         where delivery_slot_id = v_slot.id and delivery_date = v_date and fulfilment_status <> 'cancelled';
        if v_count >= v_slot.capacity then raise exception 'DELIVERY_SLOT_FULL'; end if;
      end if;
    elsif v_date is not null and exists (select 1 from public.delivery_slots s where s.is_active and (s.zone_id is null or s.zone_id = v_zone.id)) then
      raise exception 'DELIVERY_SLOT_REQUIRED';
    end if;
  end if;

  if v_provider.id = 'araf' then
    v_araf := coalesce(public.setting('araf'), '{}'::jsonb);
    if not coalesce((v_araf ->> 'display')::boolean, false) then raise exception 'ARAF_NOT_AVAILABLE'; end if;
    if (v_araf ->> 'min_order_minor') is not null and (v_quote ->> 'total_minor')::bigint < (v_araf ->> 'min_order_minor')::bigint then
      raise exception 'ARAF_BELOW_MINIMUM';
    end if;
    if (v_araf ->> 'max_order_minor') is not null and (v_quote ->> 'total_minor')::bigint > (v_araf ->> 'max_order_minor')::bigint then
      raise exception 'ARAF_ABOVE_MAXIMUM';
    end if;
    for v_line in select * from jsonb_array_elements(v_quote -> 'lines') loop
      if not ((v_line ->> 'araf_eligible')::boolean
              or coalesce(v_araf -> 'eligible_product_ids', '[]'::jsonb) ? (v_line ->> 'product_id')
              or coalesce(v_araf -> 'eligible_category_ids', '[]'::jsonb) ? (v_line ->> 'category_id')) then
        raise exception 'ARAF_ITEM_NOT_ELIGIBLE: %', v_line ->> 'product_name';
      end if;
    end loop;
  end if;

  -- customer record
  if v_user is not null then
    select id into v_customer_id from public.customers where user_id = v_user;
  end if;
  if v_customer_id is null then
    insert into public.customers (email, phone, full_name)
    values (v_email, v_phone, v_name)
    on conflict (email) where user_id is null do update set phone = excluded.phone, full_name = excluded.full_name
    returning id into v_customer_id;
  end if;

  v_minutes := case when v_provider.id = 'bank_transfer'
                    then coalesce((public.setting('bank_transfer') ->> 'expiry_hours')::int, 24) * 60
                    when v_provider.id = 'araf' then 24 * 60
                    else coalesce((public.setting('commerce') ->> 'reservation_minutes')::int, 30) end;
  v_expires := now() + make_interval(mins => v_minutes);
  v_order_number := 'CUL-' || nextval('public.order_number_seq')::text;

  insert into public.orders (
    order_number, idempotency_key, customer_id, user_id, full_name, email, phone, fulfilment_method,
    delivery_address, delivery_zone_id, delivery_slot_id, delivery_date, pickup_location_id, delivery_instructions,
    subtotal_minor, discount_minor, delivery_fee_minor, tax_minor, total_minor,
    coupon_id, coupon_code, payment_method, environment, reservation_expires_at)
  values (
    v_order_number, v_key, v_customer_id, v_user, v_name, v_email, v_phone, v_method,
    case when v_method = 'delivery' then jsonb_build_object(
      'state', trim(v_ful -> 'address' ->> 'state'), 'city', trim(v_ful -> 'address' ->> 'city'),
      'street', trim(v_ful -> 'address' ->> 'street'), 'landmark', nullif(trim(v_ful -> 'address' ->> 'landmark'), '')) end,
    case when v_method = 'delivery' then v_zone.id end,
    case when v_method = 'delivery' then v_slot.id end,
    case when v_method = 'delivery' then v_date end,
    case when v_method = 'pickup' then (v_ful ->> 'pickup_location_id')::uuid end,
    left(nullif(trim(v_ful ->> 'instructions'), ''), 500),
    (v_quote ->> 'subtotal_minor')::bigint, (v_quote ->> 'discount_minor')::bigint,
    coalesce((v_quote ->> 'delivery_fee_minor')::bigint, 0), (v_quote ->> 'tax_minor')::bigint, (v_quote ->> 'total_minor')::bigint,
    (select id from public.coupons where code = (v_quote -> 'coupon' ->> 'code')::extensions.citext and (v_quote -> 'coupon' ->> 'valid')::boolean),
    case when (v_quote -> 'coupon' ->> 'valid')::boolean then v_quote -> 'coupon' ->> 'code' end,
    v_provider.id, v_env, v_expires)
  returning id into v_order_id;

  insert into public.order_items (order_id, product_id, variant_id, category_id, product_name, variant_name, sku, image_url,
                                  unit_price_minor, unit_cost_minor, quantity, line_total_minor, options)
  select v_order_id, (l ->> 'product_id')::uuid, (l ->> 'variant_id')::uuid, (l ->> 'category_id')::uuid,
         l ->> 'product_name', l ->> 'variant_name', l ->> 'sku', l ->> 'image_url',
         (l ->> 'unit_price_minor')::bigint, pv.cost_minor, (l ->> 'quantity')::int, (l ->> 'line_total_minor')::bigint,
         coalesce(l -> 'options', '{}'::jsonb)
    from jsonb_array_elements(v_quote -> 'lines') l
    join public.product_variants pv on pv.id = (l ->> 'variant_id')::uuid;

  perform public.reserve_order_stock(v_order_id, v_expires);

  insert into public.order_status_history (order_id, kind, from_status, to_status, note, actor_id)
  values (v_order_id, 'fulfilment', null, 'pending_payment', 'Order placed', v_user);

  perform public.queue_order_notification(v_order_id, 'order_received',
            jsonb_build_object('total_minor', (v_quote ->> 'total_minor')::bigint));

  return jsonb_build_object('order_id', v_order_id, 'order_number', v_order_number,
                            'tracking_token', (select tracking_token from public.orders where id = v_order_id),
                            'total_minor', (v_quote ->> 'total_minor')::bigint, 'existing', false);
end $$;

-- ---------------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------------
create or replace function public.create_payment(p_order_id uuid, p_provider text, p_reference text, p_environment text, p_expires_at timestamptz default null)
returns public.payments language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  v_pay public.payments;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if o.payment_status in ('paid', 'partially_refunded', 'refunded') then raise exception 'ORDER_ALREADY_PAID'; end if;
  if o.fulfilment_status <> 'pending_payment' then raise exception 'ORDER_NOT_PAYABLE'; end if;
  if o.reservation_expires_at is not null and o.reservation_expires_at < now() then raise exception 'ORDER_EXPIRED'; end if;
  if o.environment <> p_environment then raise exception 'ENVIRONMENT_MISMATCH'; end if;
  insert into public.payments (order_id, provider, reference, amount_minor, currency, status, environment, expires_at)
  values (o.id, p_provider, p_reference, o.total_minor, o.currency, 'initiated', p_environment, coalesce(p_expires_at, o.reservation_expires_at))
  returning * into v_pay;
  if o.payment_method <> p_provider then
    update public.orders set payment_method = p_provider where id = o.id;
  end if;
  return v_pay;
end $$;

create or replace function public.confirm_payment(
  p_reference text, p_amount_minor bigint, p_currency text, p_provider_txn_id text,
  p_channel text default null, p_source text default 'verify', p_actor uuid default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_pay public.payments;
  o public.orders;
  v_has_active boolean;
  v_note text;
begin
  select * into v_pay from public.payments where reference = p_reference for update;
  if not found then raise exception 'PAYMENT_NOT_FOUND'; end if;
  if v_pay.status = 'success' then
    return jsonb_build_object('status', 'already_confirmed', 'order_id', v_pay.order_id);
  end if;
  select * into o from public.orders where id = v_pay.order_id for update;

  if upper(p_currency) <> v_pay.currency or p_amount_minor <> v_pay.amount_minor or v_pay.amount_minor <> o.total_minor then
    update public.payments set status = 'amount_mismatch', paid_amount_minor = p_amount_minor,
           provider_transaction_id = p_provider_txn_id, failure_reason = 'Amount or currency mismatch'
     where id = v_pay.id;
    insert into public.payment_reconciliations (payment_id, provider, reference, expected_amount_minor, provider_amount_minor,
                                                expected_currency, provider_currency, provider_status, result, notes)
    values (v_pay.id, v_pay.provider, v_pay.reference, v_pay.amount_minor, p_amount_minor, v_pay.currency, upper(p_currency), 'success',
            case when upper(p_currency) <> v_pay.currency then 'currency_mismatch' else 'amount_mismatch' end,
            'Provider reported a successful payment that does not match the order. Order not released.');
    update public.orders set requires_attention = true, attention_reason = 'Payment amount/currency mismatch on ' || v_pay.reference where id = o.id;
    perform public.queue_admin_alert('admin_payment_failed', jsonb_build_object('order_number', o.order_number,
              'reason', 'Amount mismatch: expected ' || v_pay.amount_minor || ' ' || v_pay.currency || ', received ' || p_amount_minor || ' ' || upper(p_currency)), o.id);
    return jsonb_build_object('status', 'amount_mismatch', 'order_id', o.id);
  end if;

  if o.payment_status in ('paid', 'partially_refunded', 'refunded') then
    -- A second successful payment for an already paid order: never double-fulfil; flag for refund.
    update public.payments set status = 'pending', paid_amount_minor = p_amount_minor, provider_transaction_id = p_provider_txn_id,
           failure_reason = 'Duplicate payment for an already paid order — refund required' where id = v_pay.id;
    insert into public.payment_reconciliations (payment_id, provider, reference, expected_amount_minor, provider_amount_minor, result, notes)
    values (v_pay.id, v_pay.provider, v_pay.reference, 0, p_amount_minor, 'status_mismatch', 'Duplicate payment; refund the customer.');
    update public.orders set requires_attention = true, attention_reason = 'Duplicate payment ' || v_pay.reference || ' requires refund' where id = o.id;
    return jsonb_build_object('status', 'duplicate_payment', 'order_id', o.id);
  end if;

  update public.payments
     set status = 'success', paid_amount_minor = p_amount_minor, provider_transaction_id = p_provider_txn_id,
         channel = p_channel, verified_at = now(), verified_by = p_actor, failure_reason = null
   where id = v_pay.id;

  select exists (select 1 from public.stock_reservations where order_id = o.id and status = 'active') into v_has_active;
  if not v_has_active and not exists (select 1 from public.stock_reservations where order_id = o.id and status = 'committed') then
    -- reservation lapsed (late payment): try to re-reserve, otherwise flag for refund/substitution.
    begin
      perform public.reserve_order_stock(o.id, now() + interval '1 day');
      v_has_active := true;
    exception when others then
      v_note := 'Paid after reservation lapsed and stock is no longer available — refund or substitute.';
    end;
  end if;
  if v_has_active then
    perform public.commit_order_reservations(o.id);
  end if;

  update public.orders
     set payment_status = 'paid', paid_at = now(), payment_method = v_pay.provider,
         fulfilment_status = case when fulfilment_status in ('pending_payment', 'cancelled') then 'payment_confirmed' else fulfilment_status end,
         cancelled_at = null, cancel_reason = null,
         requires_attention = (v_note is not null) or requires_attention,
         attention_reason = coalesce(v_note, attention_reason)
   where id = o.id;

  insert into public.order_status_history (order_id, kind, from_status, to_status, note, actor_id)
  values (o.id, 'payment', o.payment_status, 'paid', 'Verified via ' || v_pay.provider || ' (' || p_source || ')', p_actor);
  if o.fulfilment_status in ('pending_payment', 'cancelled') then
    insert into public.order_status_history (order_id, kind, from_status, to_status, note, actor_id)
    values (o.id, 'fulfilment', o.fulfilment_status, 'payment_confirmed', null, p_actor);
  end if;

  if o.coupon_id is not null then
    insert into public.coupon_redemptions (coupon_id, order_id, customer_id, email, amount_minor)
    values (o.coupon_id, o.id, o.customer_id, o.email, o.discount_minor)
    on conflict (order_id) do nothing;
    if found then update public.coupons set times_used = times_used + 1 where id = o.coupon_id; end if;
  end if;

  if o.fulfilment_method = 'delivery' then
    insert into public.deliveries (order_id, zone_id, slot_id, scheduled_date)
    values (o.id, o.delivery_zone_id, o.delivery_slot_id, o.delivery_date)
    on conflict (order_id) do nothing;
  end if;

  insert into public.payment_reconciliations (payment_id, provider, reference, expected_amount_minor, provider_amount_minor,
                                              expected_currency, provider_currency, provider_status, result)
  values (v_pay.id, v_pay.provider, v_pay.reference, v_pay.amount_minor, p_amount_minor, v_pay.currency, upper(p_currency), 'success', 'matched');

  perform public.queue_order_notification(o.id, 'payment_confirmed');
  perform public.queue_order_notification(o.id, 'admin_new_order');
  if v_note is not null then
    perform public.queue_admin_alert('admin_payment_failed', jsonb_build_object('order_number', o.order_number, 'reason', v_note), o.id);
  end if;
  return jsonb_build_object('status', 'confirmed', 'order_id', o.id, 'requires_attention', v_note is not null);
end $$;

create or replace function public.fail_payment(p_reference text, p_reason text, p_status text default 'failed')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_pay public.payments;
  o public.orders;
begin
  if p_status not in ('failed', 'abandoned', 'expired', 'reversed') then raise exception 'INVALID_STATUS'; end if;
  select * into v_pay from public.payments where reference = p_reference for update;
  if not found then raise exception 'PAYMENT_NOT_FOUND'; end if;
  if v_pay.status = 'success' and p_status <> 'reversed' then
    return jsonb_build_object('status', 'ignored_already_successful');
  end if;
  if v_pay.status in ('failed', 'abandoned', 'expired', 'reversed') and v_pay.status = p_status then
    return jsonb_build_object('status', 'unchanged');
  end if;
  update public.payments set status = p_status, failure_reason = left(p_reason, 500) where id = v_pay.id;
  select * into o from public.orders where id = v_pay.order_id for update;
  if p_status = 'reversed' and v_pay.status = 'success' then
    update public.orders set requires_attention = true, attention_reason = 'Payment reversed: ' || left(p_reason, 200) where id = o.id;
    perform public.queue_admin_alert('admin_settlement_discrepancy', jsonb_build_object('reference', p_reference, 'reason', p_reason), o.id);
  elsif o.payment_status in ('unpaid', 'pending') and not exists (select 1 from public.payments where order_id = o.id and status = 'success') then
    update public.orders set payment_status = 'failed' where id = o.id;
    insert into public.order_status_history (order_id, kind, from_status, to_status, note)
    values (o.id, 'payment', o.payment_status, 'failed', left(p_reason, 300));
    perform public.queue_order_notification(o.id, 'payment_failed');
  end if;
  return jsonb_build_object('status', p_status, 'order_id', o.id);
end $$;

create or replace function public.mark_payment_pending(p_reference text, p_receipt_path text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_pay public.payments;
begin
  select * into v_pay from public.payments where reference = p_reference for update;
  if not found then raise exception 'PAYMENT_NOT_FOUND'; end if;
  if v_pay.status in ('initiated', 'pending', 'failed') then
    update public.payments set status = 'pending', receipt_path = coalesce(p_receipt_path, receipt_path) where id = v_pay.id;
    update public.orders set payment_status = 'pending' where id = v_pay.order_id and payment_status in ('unpaid', 'failed');
  end if;
end $$;

-- Staff verification of a bank transfer (receipt uploads never auto-confirm).
create or replace function public.verify_bank_transfer(p_payment_id uuid, p_amount_minor bigint, p_bank_reference text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_pay public.payments;
  v_res jsonb;
begin
  perform public.require_permission('payments.verify');
  select * into v_pay from public.payments where id = p_payment_id;
  if not found or v_pay.provider <> 'bank_transfer' then raise exception 'NOT_A_BANK_TRANSFER'; end if;
  if coalesce(trim(p_bank_reference), '') = '' then raise exception 'BANK_REFERENCE_REQUIRED'; end if;
  v_res := public.confirm_payment(v_pay.reference, p_amount_minor, v_pay.currency, p_bank_reference, 'bank_transfer', 'manual', auth.uid());
  perform public.write_audit('verify_bank_transfer', 'payments', p_payment_id::text, null,
            jsonb_build_object('amount_minor', p_amount_minor, 'bank_reference', p_bank_reference, 'note', p_note, 'result', v_res));
  return v_res;
end $$;

-- ---------------------------------------------------------------------------
-- Order lifecycle
-- ---------------------------------------------------------------------------
create or replace function public.fulfilment_transition_allowed(p_from text, p_to text) returns boolean
language sql immutable as $$
  select (p_from, p_to) in (
    ('pending_payment', 'payment_confirmed'), ('pending_payment', 'cancelled'),
    ('payment_confirmed', 'preparing'), ('payment_confirmed', 'cancelled'),
    ('preparing', 'packed'), ('preparing', 'cancelled'),
    ('packed', 'ready_for_pickup'), ('packed', 'ready_for_dispatch'), ('packed', 'cancelled'),
    ('ready_for_pickup', 'delivered'), ('ready_for_pickup', 'cancelled'),
    ('ready_for_dispatch', 'out_for_delivery'), ('ready_for_dispatch', 'cancelled'),
    ('out_for_delivery', 'delivered'), ('out_for_delivery', 'failed_delivery'),
    ('failed_delivery', 'ready_for_dispatch'), ('failed_delivery', 'returned'), ('failed_delivery', 'cancelled'),
    ('delivered', 'returned'), ('returned', 'refunded'), ('cancelled', 'refunded'))
$$;

create or replace function public.update_fulfilment_status(p_order_id uuid, p_to text, p_note text default null)
returns public.orders language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  v_from text;
  v_template text;
begin
  perform public.require_permission('orders.write');
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if p_to = 'cancelled' then raise exception 'USE_CANCEL_ORDER'; end if;
  if p_to = 'refunded' then raise exception 'USE_REFUNDS'; end if;
  if not public.fulfilment_transition_allowed(o.fulfilment_status, p_to) then
    raise exception 'INVALID_TRANSITION: % -> %', o.fulfilment_status, p_to;
  end if;
  if p_to not in ('payment_confirmed') and o.payment_status not in ('paid', 'partially_refunded') then
    raise exception 'ORDER_NOT_PAID';
  end if;
  if p_to = 'payment_confirmed' then raise exception 'PAYMENT_CONFIRMATION_IS_AUTOMATIC'; end if;
  if p_to = 'ready_for_pickup' and o.fulfilment_method <> 'pickup' then raise exception 'NOT_A_PICKUP_ORDER'; end if;
  if p_to = 'ready_for_dispatch' and o.fulfilment_method <> 'delivery' then raise exception 'NOT_A_DELIVERY_ORDER'; end if;

  v_from := o.fulfilment_status;
  update public.orders set fulfilment_status = p_to where id = o.id returning * into o;
  insert into public.order_status_history (order_id, kind, from_status, to_status, note, actor_id)
  values (o.id, 'fulfilment', v_from, p_to, p_note, auth.uid());

  update public.deliveries set
    status = case p_to when 'out_for_delivery' then 'out_for_delivery' when 'delivered' then 'delivered'
                       when 'failed_delivery' then 'failed' when 'returned' then 'returned' else status end,
    dispatched_at = case when p_to = 'out_for_delivery' then now() else dispatched_at end,
    delivered_at = case when p_to = 'delivered' then now() else delivered_at end
   where order_id = o.id;

  v_template := case p_to when 'preparing' then 'order_preparing' when 'out_for_delivery' then 'order_dispatched'
                          when 'delivered' then 'order_delivered' end;
  if v_template is not null then perform public.queue_order_notification(o.id, v_template); end if;
  if p_to = 'failed_delivery' then
    perform public.queue_admin_alert('admin_delivery_exception', jsonb_build_object('order_number', o.order_number, 'reason', coalesce(p_note, 'Delivery failed')), o.id);
  end if;
  return o;
end $$;

-- Internal (service_role only). p_system = true marks automatic expiry.
create or replace function public._cancel_order(p_order_id uuid, p_reason text, p_system boolean)
returns public.orders language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  v_from text;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if o.fulfilment_status = 'cancelled' then return o; end if;
  if not public.fulfilment_transition_allowed(o.fulfilment_status, 'cancelled') then
    raise exception 'NOT_CANCELLABLE: %', o.fulfilment_status;
  end if;
  v_from := o.fulfilment_status;
  perform public.release_order_reservations(o.id, coalesce(p_reason, 'cancelled'));
  if o.payment_status in ('paid', 'partially_refunded') then
    perform public.return_committed_stock(o.id, coalesce(p_reason, 'cancelled'));
  end if;
  update public.payments set status = 'abandoned', failure_reason = 'Order cancelled'
   where order_id = o.id and status in ('initiated', 'pending');
  update public.araf_checkout_sessions set status = 'cancelled'
   where order_id = o.id and status not in ('settled', 'declined', 'failed', 'expired', 'cancelled', 'reversed');
  update public.orders
     set fulfilment_status = 'cancelled', cancelled_at = now(), cancel_reason = left(p_reason, 500),
         payment_status = case when payment_status in ('unpaid', 'pending', 'failed') then
                                 case when p_system then 'expired' else payment_status end
                               else payment_status end,
         requires_attention = case when payment_status in ('paid', 'partially_refunded') then true else requires_attention end,
         attention_reason = case when payment_status in ('paid', 'partially_refunded') then 'Cancelled after payment — refund due' else attention_reason end
   where id = o.id returning * into o;
  update public.deliveries set status = 'cancelled' where order_id = o.id;
  insert into public.order_status_history (order_id, kind, from_status, to_status, note, actor_id)
  values (o.id, 'fulfilment', v_from, 'cancelled', p_reason, auth.uid());
  perform public.queue_order_notification(o.id, 'order_cancelled');
  return o;
end $$;

create or replace function public.cancel_order(p_order_id uuid, p_reason text)
returns public.orders language plpgsql security definer set search_path = public as $$
begin
  perform public.require_permission('orders.cancel');
  if coalesce(trim(p_reason), '') = '' then raise exception 'REASON_REQUIRED'; end if;
  return public._cancel_order(p_order_id, p_reason, false);
end $$;

-- A signed-in customer may cancel their own order while it is still unpaid.
create or replace function public.cancel_my_order(p_order_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order_id and user_id = auth.uid() for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if o.fulfilment_status <> 'pending_payment' or o.payment_status not in ('unpaid', 'failed') then
    raise exception 'NOT_CANCELLABLE_BY_CUSTOMER';
  end if;
  perform public._cancel_order(o.id, 'Cancelled by customer', false);
end $$;

-- Expire unpaid orders whose reservation has lapsed (job runner). ARAF orders awaiting settlement are kept
-- until their ARAF session expires.
create or replace function public.expire_unpaid_orders() returns int
language plpgsql security definer set search_path = public as $$
declare
  r record;
  n int := 0;
begin
  for r in select o.id from public.orders o
            where o.fulfilment_status = 'pending_payment'
              and o.payment_status in ('unpaid', 'pending', 'failed')
              and o.reservation_expires_at < now()
              and not exists (select 1 from public.payments p where p.order_id = o.id and p.provider = 'bank_transfer' and p.status = 'pending')
              and not exists (select 1 from public.araf_checkout_sessions s where s.order_id = o.id
                                and s.status in ('under_review', 'offer_accepted', 'settlement_pending')
                                and (s.expires_at is null or s.expires_at > now()))
            for update skip locked loop
    perform public._cancel_order(r.id, 'Payment window expired', true);
    update public.payments set status = 'expired' where order_id = r.id and status in ('initiated', 'pending', 'abandoned');
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------------------
-- Refunds
-- ---------------------------------------------------------------------------
create or replace function public.request_refund(p_order_id uuid, p_amount_minor bigint, p_reason text, p_method text default 'provider')
returns public.refunds language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  v_pay public.payments;
  v_committed bigint;
  v_ref public.refunds;
begin
  perform public.require_permission('refunds.request');
  if p_amount_minor is null or p_amount_minor <= 0 then raise exception 'INVALID_AMOUNT'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'REASON_REQUIRED'; end if;
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  select * into v_pay from public.payments where order_id = o.id and status = 'success';
  if not found then raise exception 'NO_SUCCESSFUL_PAYMENT'; end if;
  select coalesce(sum(amount_minor), 0) into v_committed from public.refunds
   where order_id = o.id and status in ('requested', 'approved', 'processing', 'succeeded');
  if v_committed + p_amount_minor > v_pay.paid_amount_minor then raise exception 'REFUND_EXCEEDS_PAYMENT'; end if;
  if p_method = 'provider' and not (select supports_refunds from public.payment_providers where id = v_pay.provider) then
    raise exception 'PROVIDER_REFUNDS_UNSUPPORTED';
  end if;
  insert into public.refunds (order_id, payment_id, amount_minor, reason, method, requested_by)
  values (o.id, v_pay.id, p_amount_minor, left(p_reason, 500), p_method, auth.uid())
  returning * into v_ref;
  return v_ref;
end $$;

create or replace function public.approve_refund(p_refund_id uuid) returns public.refunds
language plpgsql security definer set search_path = public as $$
declare v_ref public.refunds;
begin
  perform public.require_permission('refunds.approve');
  select * into v_ref from public.refunds where id = p_refund_id for update;
  if not found then raise exception 'REFUND_NOT_FOUND'; end if;
  if v_ref.status <> 'requested' then raise exception 'REFUND_NOT_PENDING'; end if;
  if coalesce((public.setting('security') ->> 'refund_dual_control')::boolean, false)
     and v_ref.requested_by = auth.uid() then
    raise exception 'DUAL_CONTROL: a different officer must approve';
  end if;
  update public.refunds set status = 'approved', approved_by = auth.uid() where id = v_ref.id returning * into v_ref;
  return v_ref;
end $$;

create or replace function public.reject_refund(p_refund_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_permission('refunds.approve');
  update public.refunds set status = 'rejected', failure_reason = left(p_reason, 500), approved_by = auth.uid()
   where id = p_refund_id and status = 'requested';
  if not found then raise exception 'REFUND_NOT_PENDING'; end if;
end $$;

-- Called after the provider refund (or manual transfer) outcome is known.
create or replace function public.complete_refund(p_refund_id uuid, p_success boolean, p_provider_refund_id text, p_failure text default null)
returns public.refunds language plpgsql security definer set search_path = public as $$
declare
  v_ref public.refunds;
  o public.orders;
  v_total_refunded bigint;
begin
  perform public.require_permission('refunds.approve');
  select * into v_ref from public.refunds where id = p_refund_id for update;
  if not found then raise exception 'REFUND_NOT_FOUND'; end if;
  if v_ref.status not in ('approved', 'processing') then raise exception 'REFUND_NOT_APPROVED'; end if;
  if not p_success then
    update public.refunds set status = 'failed', failure_reason = left(p_failure, 500), processed_at = now()
     where id = v_ref.id returning * into v_ref;
    return v_ref;
  end if;
  update public.refunds set status = 'succeeded', provider_refund_id = p_provider_refund_id, processed_at = now()
   where id = v_ref.id returning * into v_ref;
  select * into o from public.orders where id = v_ref.order_id for update;
  v_total_refunded := o.refunded_minor + v_ref.amount_minor;
  update public.orders
     set refunded_minor = v_total_refunded,
         payment_status = case when v_total_refunded >= total_minor then 'refunded' else 'partially_refunded' end,
         fulfilment_status = case when v_total_refunded >= total_minor and fulfilment_status in ('cancelled', 'returned') then 'refunded' else fulfilment_status end,
         requires_attention = case when v_total_refunded >= total_minor then false else requires_attention end
   where id = o.id;
  insert into public.order_status_history (order_id, kind, from_status, to_status, note, actor_id)
  values (o.id, 'payment', o.payment_status,
          case when v_total_refunded >= o.total_minor then 'refunded' else 'partially_refunded' end,
          'Refund ' || v_ref.amount_minor || ' (' || v_ref.reason || ')', auth.uid());
  perform public.queue_order_notification(o.id, 'refund_initiated', jsonb_build_object('amount_minor', v_ref.amount_minor));
  return v_ref;
end $$;

-- ---------------------------------------------------------------------------
-- ARAF state machine. Approval is NOT payment; only verified settlement confirms the order.
-- ---------------------------------------------------------------------------
create or replace function public.araf_transition_allowed(p_from text, p_to text) returns boolean
language sql immutable as $$
  select (p_from, p_to) in (
    ('initiated', 'application_pending'), ('initiated', 'application_in_progress'), ('initiated', 'cancelled'),
    ('initiated', 'expired'), ('initiated', 'failed'),
    ('application_pending', 'application_in_progress'), ('application_pending', 'under_review'), ('application_pending', 'declined'),
    ('application_pending', 'cancelled'), ('application_pending', 'expired'),
    ('application_in_progress', 'under_review'), ('application_in_progress', 'offer_available'), ('application_in_progress', 'declined'),
    ('application_in_progress', 'cancelled'), ('application_in_progress', 'expired'),
    ('under_review', 'offer_available'), ('under_review', 'declined'), ('under_review', 'expired'), ('under_review', 'cancelled'),
    ('offer_available', 'offer_accepted'), ('offer_available', 'declined'), ('offer_available', 'expired'), ('offer_available', 'cancelled'),
    ('offer_accepted', 'settlement_pending'), ('offer_accepted', 'settled'), ('offer_accepted', 'failed'), ('offer_accepted', 'cancelled'),
    ('settlement_pending', 'settled'), ('settlement_pending', 'failed'), ('settlement_pending', 'expired'),
    ('settled', 'reversed'))
$$;

create or replace function public.araf_apply_status(p_session_id uuid, p_to text, p_source text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s public.araf_checkout_sessions;
  v_pay public.payments;
  v_res jsonb := '{}'::jsonb;
  v_amount bigint;
begin
  select * into s from public.araf_checkout_sessions where id = p_session_id for update;
  if not found then raise exception 'ARAF_SESSION_NOT_FOUND'; end if;
  if s.status = p_to then return jsonb_build_object('status', 'unchanged'); end if;
  if not public.araf_transition_allowed(s.status, p_to) then
    insert into public.araf_session_events (session_id, from_status, to_status, source, note)
    values (s.id, s.status, p_to, p_source, 'REJECTED: transition not allowed');
    raise exception 'ARAF_INVALID_TRANSITION: % -> %', s.status, p_to;
  end if;
  select * into v_pay from public.payments where id = s.payment_id for update;

  if p_to = 'settled' then
    v_amount := (p_data ->> 'settlement_amount_minor')::bigint;
    if v_amount is null or coalesce(p_data ->> 'settlement_reference', '') = '' then
      raise exception 'ARAF_SETTLEMENT_DETAILS_REQUIRED';
    end if;
    update public.araf_checkout_sessions
       set status = 'settled', settled_at = now(), settlement_reference = p_data ->> 'settlement_reference',
           settlement_amount_minor = v_amount
     where id = s.id;
    v_res := public.confirm_payment(v_pay.reference, v_amount, coalesce(p_data ->> 'currency', 'NGN'),
                                    p_data ->> 'settlement_reference', 'araf', 'araf_' || p_source, null);
    if v_res ->> 'status' = 'amount_mismatch' then
      perform public.queue_admin_alert('admin_settlement_discrepancy',
        jsonb_build_object('reference', p_data ->> 'settlement_reference', 'reason', 'ARAF settlement amount does not match the order total'), s.order_id);
    end if;
  else
    update public.araf_checkout_sessions
       set status = p_to,
           decision_at = case when p_to in ('offer_available', 'declined') then now() else decision_at end,
           offer_summary = coalesce(p_data -> 'offer_summary', offer_summary),
           external_session_id = coalesce(external_session_id, p_data ->> 'external_session_id')
     where id = s.id;
    if p_to in ('declined', 'failed', 'expired', 'cancelled') then
      v_res := public.fail_payment(v_pay.reference, 'ARAF ' || p_to, case when p_to = 'expired' then 'expired' when p_to = 'cancelled' then 'abandoned' else 'failed' end);
    elsif p_to = 'reversed' then
      v_res := public.fail_payment(v_pay.reference, 'ARAF settlement reversed', 'reversed');
    elsif v_pay.status = 'initiated' then
      update public.payments set status = 'pending' where id = v_pay.id;
      update public.orders set payment_status = 'pending' where id = s.order_id and payment_status = 'unpaid';
    end if;
  end if;

  insert into public.araf_session_events (session_id, from_status, to_status, source, note)
  values (s.id, s.status, p_to, p_source, left(p_data ->> 'note', 300));
  return jsonb_build_object('status', p_to, 'payment', v_res);
end $$;

-- ---------------------------------------------------------------------------
-- Inventory administration
-- ---------------------------------------------------------------------------
create or replace function public.receive_batch(
  p_variant_id uuid, p_location_id uuid, p_batch_number text, p_quantity int,
  p_expires_on date default null, p_manufactured_on date default null, p_unit_cost_minor bigint default null,
  p_supplier text default null, p_quality_status text default 'released', p_notes text default null,
  p_storage text default null
) returns public.inventory_batches language plpgsql security definer set search_path = public as $$
declare b public.inventory_batches;
begin
  perform public.require_permission('inventory.write');
  if p_quantity is null or p_quantity <= 0 then raise exception 'INVALID_QUANTITY'; end if;
  if p_expires_on is not null and p_expires_on < public.lagos_today() then raise exception 'BATCH_ALREADY_EXPIRED'; end if;
  insert into public.inventory_batches (variant_id, location_id, batch_number, manufactured_on, expires_on, qty_received, qty_available,
                                        unit_cost_minor, supplier, quality_status, notes, storage_requirements, created_by)
  values (p_variant_id, p_location_id, trim(p_batch_number), p_manufactured_on, p_expires_on, p_quantity, p_quantity,
          p_unit_cost_minor, p_supplier, p_quality_status, p_notes, p_storage, auth.uid())
  returning * into b;
  insert into public.inventory_movements (batch_id, variant_id, movement_type, quantity, reference_type, reason, actor_id)
  values (b.id, b.variant_id, 'receive', p_quantity, 'batch', 'Received ' || b.batch_number, auth.uid());
  return b;
end $$;

-- kind: 'damage' | 'expire' (move available units out), 'adjust' (signed correction after a count)
create or replace function public.adjust_batch(p_batch_id uuid, p_kind text, p_quantity int, p_reason text)
returns public.inventory_batches language plpgsql security definer set search_path = public as $$
declare b public.inventory_batches;
begin
  perform public.require_permission('inventory.write');
  if coalesce(trim(p_reason), '') = '' then raise exception 'REASON_REQUIRED'; end if;
  select * into b from public.inventory_batches where id = p_batch_id for update;
  if not found then raise exception 'BATCH_NOT_FOUND'; end if;
  if p_kind in ('damage', 'expire') then
    if p_quantity <= 0 or p_quantity > b.qty_available then raise exception 'INVALID_QUANTITY'; end if;
    update public.inventory_batches
       set qty_available = qty_available - p_quantity,
           qty_damaged = qty_damaged + case when p_kind = 'damage' then p_quantity else 0 end,
           qty_expired = qty_expired + case when p_kind = 'expire' then p_quantity else 0 end
     where id = b.id returning * into b;
  elsif p_kind = 'adjust' then
    if p_quantity = 0 or b.qty_available + p_quantity < 0 then raise exception 'INVALID_QUANTITY'; end if;
    update public.inventory_batches
       set qty_available = qty_available + p_quantity, qty_adjusted = qty_adjusted + p_quantity
     where id = b.id returning * into b;
  else
    raise exception 'INVALID_KIND';
  end if;
  insert into public.inventory_movements (batch_id, variant_id, movement_type, quantity, reference_type, reason, actor_id)
  values (b.id, b.variant_id, p_kind, p_quantity, 'manual', p_reason, auth.uid());
  return b;
end $$;

create or replace function public.set_batch_quality(p_batch_id uuid, p_status text, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare b public.inventory_batches;
begin
  perform public.require_permission('inventory.write');
  select * into b from public.inventory_batches where id = p_batch_id for update;
  if not found then raise exception 'BATCH_NOT_FOUND'; end if;
  update public.inventory_batches set quality_status = p_status where id = b.id;
  insert into public.inventory_movements (batch_id, variant_id, movement_type, quantity, reference_type, reason, actor_id)
  values (b.id, b.variant_id, case when p_status = 'released' then 'quality_release' else 'quality_hold' end, b.qty_available, 'manual', p_reason, auth.uid());
end $$;

-- Move available units of expired batches into qty_expired (job runner, daily).
create or replace function public.expire_batches() returns int
language plpgsql security definer set search_path = public as $$
declare
  b record;
  n int := 0;
begin
  for b in select * from public.inventory_batches where expires_on < public.lagos_today() and qty_available > 0 for update skip locked loop
    update public.inventory_batches set qty_expired = qty_expired + b.qty_available, qty_available = 0 where id = b.id;
    insert into public.inventory_movements (batch_id, variant_id, movement_type, quantity, reference_type, reason)
    values (b.id, b.variant_id, 'expire', b.qty_available, 'system', 'Automatic expiry');
    n := n + 1;
  end loop;
  return n;
end $$;

-- Public, aggregate availability for storefront variants.
create or replace function public.variant_availability(p_variant_ids uuid[])
returns table (variant_id uuid, available int, in_stock boolean)
language sql stable security definer set search_path = public as $$
  select v.id, case when v.track_inventory then public.sellable_qty(v.id) else 9999 end,
         case when v.track_inventory then public.sellable_qty(v.id) > 0 else true end
    from public.product_variants v
    join public.products p on p.id = v.product_id
   where v.id = any (p_variant_ids) and p.status = 'active' and v.is_active
$$;

-- ---------------------------------------------------------------------------
-- Customer-facing helpers
-- ---------------------------------------------------------------------------
create or replace function public.track_order(p_order_number text, p_email text default null, p_token text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare o public.orders;
begin
  select * into o from public.orders
   where order_number = upper(trim(p_order_number))
     and ((p_token is not null and tracking_token = p_token)
          or (p_email is not null and email = lower(trim(p_email))::extensions.citext));
  if not found then return null; end if;
  return jsonb_build_object(
    'order_number', o.order_number, 'placed_at', o.placed_at, 'payment_status', o.payment_status,
    'fulfilment_status', o.fulfilment_status, 'fulfilment_method', o.fulfilment_method,
    'delivery_date', o.delivery_date, 'total_minor', o.total_minor, 'payment_method', o.payment_method,
    'first_name', split_part(o.full_name, ' ', 1), 'tracking_token', o.tracking_token,
    'items', (select jsonb_agg(jsonb_build_object('name', product_name, 'variant', variant_name, 'quantity', quantity,
                                                  'line_total_minor', line_total_minor, 'image_url', image_url) order by created_at)
                from public.order_items where order_id = o.id),
    'subtotal_minor', o.subtotal_minor, 'discount_minor', o.discount_minor, 'delivery_fee_minor', o.delivery_fee_minor,
    'tax_minor', o.tax_minor,
    'history', (select jsonb_agg(jsonb_build_object('status', to_status, 'kind', kind, 'at', created_at) order by id)
                  from public.order_status_history where order_id = o.id));
end $$;

-- ---------------------------------------------------------------------------
-- Delivery personnel
-- ---------------------------------------------------------------------------
create or replace function public.my_deliveries(p_include_done boolean default false)
returns table (delivery_id uuid, order_number text, status text, scheduled_date date, slot_label text,
               recipient text, phone text, address jsonb, instructions text, items jsonb, fulfilment_status text)
language sql stable security definer set search_path = public as $$
  select d.id, o.order_number, d.status, d.scheduled_date, s.label,
         o.full_name, o.phone, o.delivery_address, o.delivery_instructions,
         (select jsonb_agg(jsonb_build_object('name', oi.product_name, 'variant', oi.variant_name, 'quantity', oi.quantity))
            from public.order_items oi where oi.order_id = o.id),
         o.fulfilment_status
    from public.delivery_assignments a
    join public.deliveries d on d.id = a.delivery_id
    join public.orders o on o.id = d.order_id
    left join public.delivery_slots s on s.id = d.slot_id
   where a.courier_id = auth.uid() and a.is_active and public.has_permission('delivery.perform')
     and (p_include_done or d.status not in ('delivered', 'returned', 'cancelled'))
   order by d.scheduled_date nulls last, s.start_time nulls last
$$;

create or replace function public.courier_update_delivery(p_delivery_id uuid, p_action text, p_data jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  d public.deliveries;
  o public.orders;
  v_to text;
begin
  if not public.has_permission('delivery.perform') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select d2.* into d from public.deliveries d2
    join public.delivery_assignments a on a.delivery_id = d2.id and a.is_active and a.courier_id = auth.uid()
   where d2.id = p_delivery_id for update of d2;
  if not found then raise exception 'NOT_ASSIGNED' using errcode = '42501'; end if;
  select * into o from public.orders where id = d.order_id for update;
  if o.payment_status not in ('paid', 'partially_refunded') then raise exception 'ORDER_NOT_PAID'; end if;

  if p_action = 'collected' then
    if d.status not in ('assigned', 'pending', 'failed') then raise exception 'INVALID_ACTION'; end if;
    update public.deliveries set status = 'collected', collected_at = now() where id = d.id;
    return;
  elsif p_action = 'out_for_delivery' then
    v_to := 'out_for_delivery';
  elsif p_action = 'delivered' then
    if coalesce(trim(p_data ->> 'recipient_name'), '') = '' then raise exception 'RECIPIENT_REQUIRED'; end if;
    v_to := 'delivered';
  elsif p_action = 'failed' then
    if coalesce(trim(p_data ->> 'reason'), '') = '' then raise exception 'REASON_REQUIRED'; end if;
    v_to := 'failed_delivery';
  else
    raise exception 'INVALID_ACTION';
  end if;

  if not public.fulfilment_transition_allowed(o.fulfilment_status, v_to) then
    raise exception 'INVALID_TRANSITION: % -> %', o.fulfilment_status, v_to;
  end if;
  update public.orders set fulfilment_status = v_to where id = o.id;
  insert into public.order_status_history (order_id, kind, from_status, to_status, note, actor_id)
  values (o.id, 'fulfilment', o.fulfilment_status, v_to, left(coalesce(p_data ->> 'reason', p_data ->> 'note'), 300), auth.uid());
  update public.deliveries set
    status = case v_to when 'out_for_delivery' then 'out_for_delivery' when 'delivered' then 'delivered' else 'failed' end,
    dispatched_at = case when v_to = 'out_for_delivery' then now() else dispatched_at end,
    delivered_at = case when v_to = 'delivered' then now() else delivered_at end,
    recipient_name = coalesce(left(p_data ->> 'recipient_name', 120), recipient_name),
    proof_path = coalesce(p_data ->> 'proof_path', proof_path),
    failure_reason = case when v_to = 'failed_delivery' then left(p_data ->> 'reason', 300) else failure_reason end
   where id = d.id;
  perform public.queue_order_notification(o.id, case v_to when 'out_for_delivery' then 'order_dispatched'
                                                          when 'delivered' then 'order_delivered' else 'admin_delivery_exception' end,
                                          jsonb_build_object('reason', p_data ->> 'reason'));
end $$;

create or replace function public.assign_delivery(p_delivery_id uuid, p_courier_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_permission('delivery.manage');
  if not exists (select 1 from public.user_roles where user_id = p_courier_id and role_id = 'delivery_personnel') then
    raise exception 'NOT_A_COURIER';
  end if;
  update public.delivery_assignments set is_active = false where delivery_id = p_delivery_id and is_active;
  insert into public.delivery_assignments (delivery_id, courier_id, assigned_by) values (p_delivery_id, p_courier_id, auth.uid());
  update public.deliveries set status = 'assigned' where id = p_delivery_id and status in ('pending', 'failed');
end $$;

-- ---------------------------------------------------------------------------
-- Subscriptions (customer self-service)
-- ---------------------------------------------------------------------------
create or replace function public.subscription_action(p_subscription_id uuid, p_action text, p_until date default null)
returns public.subscriptions language plpgsql security definer set search_path = public as $$
declare
  s public.subscriptions;
  v_step interval;
begin
  select * into s from public.subscriptions where id = p_subscription_id for update;
  if not found or (s.user_id is distinct from auth.uid() and not public.has_permission('subscriptions.manage')) then
    raise exception 'NOT_FOUND';
  end if;
  v_step := case s.frequency when 'weekly' then interval '7 days' when 'biweekly' then interval '14 days'
                             when 'monthly' then interval '1 month' else make_interval(days => s.interval_days) end;
  if p_action = 'pause' and s.status = 'active' then
    update public.subscriptions set status = 'paused', paused_until = p_until where id = s.id returning * into s;
  elsif p_action = 'resume' and s.status = 'paused' then
    update public.subscriptions set status = 'active', paused_until = null,
           next_delivery_date = greatest(coalesce(next_delivery_date, public.lagos_today() + 1), public.lagos_today() + 1)
     where id = s.id returning * into s;
  elsif p_action = 'skip' and s.status = 'active' then
    update public.subscriptions set next_delivery_date = (coalesce(next_delivery_date, public.lagos_today()) + v_step)::date
     where id = s.id returning * into s;
  elsif p_action = 'cancel' and s.status <> 'cancelled' then
    update public.subscriptions set status = 'cancelled', cancelled_at = now() where id = s.id returning * into s;
  else
    raise exception 'INVALID_ACTION';
  end if;
  insert into public.subscription_events (subscription_id, event, detail, actor_id)
  values (s.id, case p_action when 'pause' then 'paused' when 'resume' then 'resumed' when 'skip' then 'skipped' else 'cancelled' end,
          jsonb_build_object('until', p_until), auth.uid());
  return s;
end $$;

-- ---------------------------------------------------------------------------
-- Reporting (collected revenue counts only verified payments)
-- ---------------------------------------------------------------------------
create or replace function public.admin_dashboard(p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_threshold int := coalesce((public.setting('notifications') ->> 'low_stock_threshold')::int, 10);
  v_days int := coalesce((public.setting('notifications') ->> 'near_expiry_days')::int, 3);
  v_today date := public.lagos_today();
  v jsonb;
begin
  perform public.require_permission('dashboard.view');
  select jsonb_build_object(
    'sales_today_minor', (select coalesce(sum(total_minor - refunded_minor), 0) from public.orders
                           where paid_at is not null and (paid_at at time zone 'Africa/Lagos')::date = v_today and environment = 'live'),
    'sales_week_minor', (select coalesce(sum(total_minor - refunded_minor), 0) from public.orders
                          where paid_at is not null and paid_at >= date_trunc('week', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos' and environment = 'live'),
    'sales_month_minor', (select coalesce(sum(total_minor - refunded_minor), 0) from public.orders
                           where paid_at is not null and paid_at >= date_trunc('month', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos' and environment = 'live'),
    'range', (select jsonb_build_object(
        'gross_order_value_minor', coalesce(sum(total_minor), 0),
        'orders', count(*),
        'paid_orders', count(*) filter (where paid_at is not null),
        'collected_minor', coalesce(sum(total_minor) filter (where paid_at is not null), 0),
        'refunded_minor', coalesce(sum(refunded_minor), 0),
        'discount_minor', coalesce(sum(discount_minor) filter (where paid_at is not null), 0),
        'net_revenue_minor', coalesce(sum(total_minor - refunded_minor) filter (where paid_at is not null), 0),
        'average_order_value_minor', coalesce((avg(total_minor) filter (where paid_at is not null))::bigint, 0))
        from public.orders where placed_at >= p_from and placed_at < p_to and environment = 'live'),
    'pending_orders', (select count(*) from public.orders where fulfilment_status in ('payment_confirmed', 'preparing', 'packed', 'ready_for_pickup', 'ready_for_dispatch')),
    'pending_payments', (select count(*) from public.orders where fulfilment_status = 'pending_payment' and payment_status in ('unpaid', 'pending')),
    'awaiting_bank_verification', (select count(*) from public.payments where provider = 'bank_transfer' and status = 'pending'),
    'attention', (select count(*) from public.orders where requires_attention),
    'completed_deliveries', (select count(*) from public.deliveries where status = 'delivered' and delivered_at >= p_from and delivered_at < p_to),
    'repeat_customers', (select count(*) from (select customer_id from public.orders where paid_at is not null and environment = 'live'
                                               group by customer_id having count(*) > 1) t),
    'bestsellers', (select coalesce(jsonb_agg(t), '[]'::jsonb) from (
        select oi.product_name as name, sum(oi.quantity) as units, sum(oi.line_total_minor) as revenue_minor
          from public.order_items oi join public.orders o on o.id = oi.order_id
         where o.paid_at is not null and o.paid_at >= p_from and o.paid_at < p_to and o.environment = 'live'
         group by oi.product_name order by units desc limit 5) t),
    'low_stock', (select coalesce(jsonb_agg(t), '[]'::jsonb) from (
        select p.name as product, v.name as variant, v.sku, public.sellable_qty(v.id) as qty
          from public.product_variants v join public.products p on p.id = v.product_id
         where p.status = 'active' and v.is_active and v.track_inventory and public.sellable_qty(v.id) <= v_threshold
         order by 4 asc limit 20) t),
    'near_expiry', (select coalesce(jsonb_agg(t), '[]'::jsonb) from (
        select b.id, b.batch_number, b.expires_on, b.qty_available, p.name as product, v.name as variant
          from public.inventory_batches b join public.product_variants v on v.id = b.variant_id join public.products p on p.id = v.product_id
         where b.qty_available > 0 and b.expires_on between v_today and v_today + v_days
         order by b.expires_on limit 20) t),
    'revenue_by_provider', (select coalesce(jsonb_agg(t), '[]'::jsonb) from (
        select p.provider, sum(p.paid_amount_minor) as amount_minor, count(*) as payments
          from public.payments p where p.status = 'success' and p.verified_at >= p_from and p.verified_at < p_to and p.environment = 'live'
         group by p.provider order by 2 desc) t),
    'sales_by_category', (select coalesce(jsonb_agg(t), '[]'::jsonb) from (
        select coalesce(c.name, 'Uncategorised') as category, sum(oi.line_total_minor) as revenue_minor
          from public.order_items oi join public.orders o on o.id = oi.order_id left join public.categories c on c.id = oi.category_id
         where o.paid_at is not null and o.paid_at >= p_from and o.paid_at < p_to and o.environment = 'live'
         group by 1 order by 2 desc) t),
    'daily', (select coalesce(jsonb_agg(t order by t.day), '[]'::jsonb) from (
        select (paid_at at time zone 'Africa/Lagos')::date as day, sum(total_minor) as collected_minor, count(*) as orders
          from public.orders where paid_at >= p_from and paid_at < p_to and environment = 'live'
         group by 1) t),
    'test_mode_orders', (select count(*) from public.orders where environment = 'test' and placed_at >= p_from and placed_at < p_to)
  ) into v;
  return v;
end $$;

create or replace function public.report_sales(p_from timestamptz, p_to timestamptz, p_group text, p_environment text default 'live')
returns table (label text, orders bigint, units bigint, gross_minor bigint, discount_minor bigint, refunded_minor bigint,
               net_minor bigint, cogs_minor bigint, gross_profit_minor bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_permission('reports.view');
  if p_group not in ('day', 'week', 'month', 'product', 'variant', 'category', 'payment_method', 'zone') then
    raise exception 'INVALID_GROUP';
  end if;
  return query
  with paid as (
    select o.* from public.orders o
     where o.paid_at is not null and o.paid_at >= p_from and o.paid_at < p_to and o.environment = p_environment
  ), lines as (
    select o.id as order_id, o.paid_at, o.payment_method, o.delivery_zone_id, oi.product_name, oi.variant_name, oi.sku, oi.category_id,
           oi.quantity, oi.line_total_minor, oi.unit_cost_minor,
           -- allocate order-level discount/refund proportionally to lines
           case when o.subtotal_minor > 0 then (o.discount_minor * oi.line_total_minor / o.subtotal_minor) else 0 end as line_discount,
           case when o.total_minor > 0 then (o.refunded_minor * oi.line_total_minor / greatest(o.subtotal_minor, 1)) else 0 end as line_refund
      from paid o join public.order_items oi on oi.order_id = o.id
  )
  select case p_group
           when 'day' then to_char(l.paid_at at time zone 'Africa/Lagos', 'YYYY-MM-DD')
           when 'week' then to_char(date_trunc('week', l.paid_at at time zone 'Africa/Lagos'), 'IYYY-"W"IW')
           when 'month' then to_char(l.paid_at at time zone 'Africa/Lagos', 'YYYY-MM')
           when 'product' then l.product_name
           when 'variant' then l.product_name || ' — ' || l.variant_name
           when 'category' then coalesce((select c.name from public.categories c where c.id = l.category_id), 'Uncategorised')
           when 'payment_method' then l.payment_method
           else coalesce((select z.name from public.delivery_zones z where z.id = l.delivery_zone_id), 'Pickup')
         end as label,
         count(distinct l.order_id)::bigint,
         sum(l.quantity)::bigint,
         sum(l.line_total_minor)::bigint,
         sum(l.line_discount)::bigint,
         sum(l.line_refund)::bigint,
         (sum(l.line_total_minor) - sum(l.line_discount) - sum(l.line_refund))::bigint,
         case when bool_and(l.unit_cost_minor is not null) then sum(l.unit_cost_minor * l.quantity)::bigint end,
         case when bool_and(l.unit_cost_minor is not null)
              then (sum(l.line_total_minor) - sum(l.line_discount) - sum(l.line_refund) - sum(l.unit_cost_minor * l.quantity))::bigint end
    from lines l
   group by 1
   order by 1;
end $$;

create or replace function public.report_inventory()
returns table (product text, variant text, sku text, available bigint, reserved bigint, sold bigint, damaged bigint,
               expired bigint, sellable int, valuation_minor bigint, next_expiry date)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_permission('inventory.read');
  return query
  select p.name, v.name, v.sku,
         coalesce(sum(b.qty_available), 0)::bigint, coalesce(sum(b.qty_reserved), 0)::bigint, coalesce(sum(b.qty_sold), 0)::bigint,
         coalesce(sum(b.qty_damaged), 0)::bigint, coalesce(sum(b.qty_expired), 0)::bigint,
         public.sellable_qty(v.id),
         coalesce(sum(b.qty_available * coalesce(b.unit_cost_minor, v.cost_minor, 0)), 0)::bigint,
         min(b.expires_on) filter (where b.qty_available > 0)
    from public.product_variants v
    join public.products p on p.id = v.product_id
    left join public.inventory_batches b on b.variant_id = v.id
   where v.track_inventory and p.status <> 'archived'
   group by p.name, v.name, v.sku, v.id
   order by p.name, v.name;
end $$;
