-- New order numbers use the Dear and Daily prefix (DD-). Existing CUL- orders keep their numbers.
-- Identical to the previous place_order except for the prefix.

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
  v_order_number := 'DD-' || nextval('public.order_number_seq')::text;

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
