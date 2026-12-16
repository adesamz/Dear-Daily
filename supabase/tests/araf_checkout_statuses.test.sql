-- Pay with ARAF checkout-status migration (20261216000100): regression assertions.
--
-- Run against a database where every migration and supabase/seed.sql have been applied:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/araf_checkout_statuses.test.sql
--
-- Everything runs in one transaction that is rolled back, so no data remains. Any failed assertion raises
-- an exception, which stops psql with a non-zero exit code.

begin;

do $$
declare
  v_variant uuid;
  v_order jsonb;
  v_order_id uuid;
  v_pay public.payments;
  v_payment_id uuid;
  v_session uuid := gen_random_uuid();
  v_session_b uuid := gen_random_uuid();
  v_ref text := 'TST-ARAF-' || substr(md5(random()::text), 1, 10);
  v_res jsonb;
  v_row public.araf_checkout_sessions;
  v_payment_status text;
  v_order_status text;
  v_failed boolean;
begin
  -- Enable the ARAF method for this transaction only.
  update public.site_settings
     set value = jsonb_set(jsonb_set(value, '{display}', 'true'::jsonb), '{min_order_minor}', 'null'::jsonb)
   where key = 'araf';

  select v.id into v_variant
    from public.product_variants v
    join public.products p on p.id = v.product_id
   where p.araf_eligible and p.status = 'active'
   limit 1;
  if v_variant is null then raise exception 'SETUP: no ARAF-eligible seeded variant'; end if;
  insert into public.inventory_batches (variant_id, location_id, batch_number, received_on, manufactured_on, expires_on, qty_received, qty_available)
  values (v_variant, '50000000-0000-4000-8000-000000000001', 'ARAF-TEST-' || substr(md5(random()::text), 1, 8),
          current_date, current_date, current_date + 10, 10, 10);

  v_order := public.place_order(jsonb_build_object(
    'idempotency_key', 'araf-status-test-' || v_ref,
    'environment', 'test',
    'customer', jsonb_build_object('full_name', 'Ada Test', 'email', 'ada.test@example.test', 'phone', '08031234567'),
    'fulfilment', jsonb_build_object('method', 'pickup', 'pickup_location_id', '50000000-0000-4000-8000-000000000001'),
    'payment_method', 'araf',
    'items', jsonb_build_array(jsonb_build_object('variant_id', v_variant, 'quantity', 1, 'options', '{}'::jsonb))
  ));
  v_order_id := (v_order ->> 'order_id')::uuid;

  v_pay := public.create_payment(v_order_id, 'araf', v_ref, 'test');
  v_payment_id := v_pay.id;

  insert into public.araf_checkout_sessions (id, order_id, payment_id, environment)
  values (v_session, v_order_id, v_payment_id, 'sandbox');

  -- 1. Constraints reject values outside the documented sets.
  v_failed := false;
  begin
    update public.araf_checkout_sessions set checkout_status = 'settled' where id = v_session;
  exception when check_violation then v_failed := true; end;
  if not v_failed then raise exception 'ASSERT: checkout_status accepted an invalid value'; end if;

  v_failed := false;
  begin
    update public.araf_checkout_sessions set financing_status = 'credit_approved' where id = v_session;
  exception when check_violation then v_failed := true; end;
  if not v_failed then raise exception 'ASSERT: financing_status accepted an invalid value'; end if;

  -- 2. Starting checkout records the hosted session and moves the payment to pending (not paid).
  v_res := public.araf_checkout_started(v_session, 'cs_test_1', 'ARAF-2026-000010', 'partner_1', 'https://pay-with-araf.example/c/cs_test_1', now() + interval '1 hour');
  if v_res ->> 'checkout_status' <> 'pending' then raise exception 'ASSERT: checkout did not start pending'; end if;
  select * into v_row from public.araf_checkout_sessions where id = v_session;
  if v_row.application_reference <> 'ARAF-2026-000010' or v_row.status <> 'application_pending' then
    raise exception 'ASSERT: application reference / legacy status not stored';
  end if;
  select status into v_payment_status from public.payments where id = v_payment_id;
  select payment_status into v_order_status from public.orders where id = v_order_id;
  if v_payment_status <> 'pending' or v_order_status <> 'pending' then
    raise exception 'ASSERT: starting checkout changed payment/order to something other than pending (% / %)', v_payment_status, v_order_status;
  end if;

  -- 3. Repeating the same start is harmless.
  perform public.araf_checkout_started(v_session, 'cs_test_1', 'ARAF-2026-000010', 'partner_1', 'https://pay-with-araf.example/c/cs_test_1', now() + interval '1 hour');

  -- 4. A conflicting external session or application reference is refused.
  v_failed := false;
  begin
    perform public.araf_checkout_started(v_session, 'cs_other', 'ARAF-2026-000010', 'partner_1', 'https://x.example/c', now() + interval '1 hour');
  exception when others then v_failed := sqlerrm like '%ARAF_EXTERNAL_SESSION_CONFLICT%'; end;
  if not v_failed then raise exception 'ASSERT: external session conflict was not refused'; end if;

  -- 5. Application references are unique across sessions.
  v_pay := public.create_payment(v_order_id, 'araf', v_ref || '-b', 'test');
  insert into public.araf_checkout_sessions (id, order_id, payment_id, environment)
  values (v_session_b, v_order_id, v_pay.id, 'sandbox');
  v_failed := false;
  begin
    perform public.araf_checkout_started(v_session_b, 'cs_test_b', 'ARAF-2026-000010', 'partner_1', 'https://x.example/c', now() + interval '1 hour');
  exception when unique_violation then v_failed := true; end;
  if not v_failed then raise exception 'ASSERT: duplicate application reference was accepted'; end if;

  -- 6. Event processing: duplicates, same-version events, stale events, invalid input.
  v_res := public.araf_sync_partner_event(v_session, 'evt_1', 0, 'pending', 'not_started', null, null, 'application.created');
  if v_res ->> 'status' <> 'processed' then raise exception 'ASSERT: first event not processed (%)', v_res; end if;

  v_res := public.araf_sync_partner_event(v_session, 'evt_1', 0, 'pending', 'not_started', null, null, 'application.created');
  if v_res ->> 'status' <> 'duplicate' then raise exception 'ASSERT: replayed event not reported duplicate (%)', v_res; end if;

  -- Several events share one application version; the same-version event must still apply.
  v_res := public.araf_sync_partner_event(v_session, 'evt_2', 0, null, 'pending', null, null, 'application.under_review');
  if v_res ->> 'status' <> 'processed' then raise exception 'ASSERT: same-version event was dropped (%)', v_res; end if;

  v_res := public.araf_sync_partner_event(v_session, 'evt_3', 1, null, 'approved', null, null, 'financing.approved');
  if v_res ->> 'status' <> 'processed' then raise exception 'ASSERT: newer event not processed (%)', v_res; end if;

  v_res := public.araf_sync_partner_event(v_session, 'evt_late', 0, null, 'declined', null, null, 'application.declined');
  if v_res ->> 'status' <> 'stale' then raise exception 'ASSERT: stale event was not ignored (%)', v_res; end if;

  select * into v_row from public.araf_checkout_sessions where id = v_session;
  if v_row.financing_status <> 'approved' or v_row.resource_version <> 1 or v_row.status <> 'offer_available' then
    raise exception 'ASSERT: stale event changed state (financing %, version %, status %)', v_row.financing_status, v_row.resource_version, v_row.status;
  end if;

  -- 7. Partner events never confirm payment, settle, or authorise release.
  select status into v_payment_status from public.payments where id = v_payment_id;
  select payment_status, fulfilment_status into v_order_status, v_ref from public.orders where id = v_order_id;
  if v_payment_status = 'success' or v_order_status = 'paid' then raise exception 'ASSERT: partner event confirmed payment'; end if;
  if v_row.status = 'settled' or v_row.release_status is not null then raise exception 'ASSERT: partner event set settlement or release'; end if;

  v_res := public.araf_sync_partner_event(v_session, 'evt_bad', -1, 'pending', null, null, null, 'bad');
  raise exception 'ASSERT: negative resource version accepted';
exception when others then
  if sqlerrm not like '%ARAF_EVENT_INVALID%' then raise; end if;
end $$;

-- 8. Service-role-only execution.
do $$
declare
  v_denied boolean := false;
begin
  set local role anon;
  begin
    perform public.araf_sync_partner_event(gen_random_uuid(), 'evt_anon', 0, 'pending', null, null, null, 'x');
  exception when insufficient_privilege then v_denied := true; when others then v_denied := sqlerrm not like '%ARAF_SESSION_NOT_FOUND%'; end;
  reset role;
  if not v_denied then raise exception 'ASSERT: anon could execute araf_sync_partner_event'; end if;
end $$;

-- 9. Row-level security: a signed-in customer cannot read ARAF session rows (staff-only policy).
do $$
declare
  v_count bigint := 0;
  v_denied boolean := false;
begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  begin
    select count(*) into v_count from public.araf_checkout_sessions;
  exception when insufficient_privilege then v_denied := true; end;
  reset role;
  if not v_denied and v_count <> 0 then raise exception 'ASSERT: a customer could read ARAF session rows (%)', v_count; end if;
end $$;

rollback;
