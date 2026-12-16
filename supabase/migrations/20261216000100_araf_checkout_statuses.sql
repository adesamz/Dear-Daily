-- Separate the merchant checkout lifecycle from future financing, vendor-payment and release states.
-- The legacy `status` column remains for the local simulator path only.
alter table public.araf_checkout_sessions
  add column application_reference text,
  add column partner_id text,
  add column checkout_status text not null default 'initiated'
    check (checkout_status in ('initiated', 'pending', 'in_progress', 'cancelled', 'expired', 'failed', 'completed')),
  add column financing_status text not null default 'not_started'
    check (financing_status in ('not_started', 'pending', 'approved', 'declined', 'booked')),
  add column vendor_payment_status text
    check (vendor_payment_status is null or vendor_payment_status in ('payment_pending', 'payment_confirmed', 'payment_failed')),
  add column release_status text
    check (release_status is null or release_status in ('release_pending', 'release_authorized', 'release_suspended')),
  add column resource_version integer not null default -1,
  add column last_event_id text;

create unique index araf_checkout_sessions_application_reference_uidx
  on public.araf_checkout_sessions(application_reference)
  where application_reference is not null;

alter table public.araf_session_events
  add column event_id text,
  add column resource_version integer;

create unique index araf_session_events_event_id_uidx
  on public.araf_session_events(event_id)
  where event_id is not null;

create or replace function public.araf_checkout_started(
  p_session_id uuid,
  p_external_session_id text,
  p_application_reference text,
  p_partner_id text,
  p_checkout_url text,
  p_expires_at timestamptz
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s public.araf_checkout_sessions;
  v_old text;
begin
  if coalesce(trim(p_external_session_id), '') = '' or
     coalesce(trim(p_application_reference), '') = '' or
     coalesce(trim(p_partner_id), '') = '' or
     coalesce(trim(p_checkout_url), '') = '' then
    raise exception 'ARAF_CHECKOUT_RESPONSE_INVALID';
  end if;

  select * into s from public.araf_checkout_sessions where id = p_session_id for update;
  if not found then raise exception 'ARAF_SESSION_NOT_FOUND'; end if;
  if s.external_session_id is not null and s.external_session_id <> p_external_session_id then
    raise exception 'ARAF_EXTERNAL_SESSION_CONFLICT';
  end if;
  if s.application_reference is not null and s.application_reference <> p_application_reference then
    raise exception 'ARAF_APPLICATION_REFERENCE_CONFLICT';
  end if;

  v_old := s.checkout_status;
  update public.araf_checkout_sessions
     set external_session_id = p_external_session_id,
         application_reference = p_application_reference,
         partner_id = p_partner_id,
         checkout_url = p_checkout_url,
         expires_at = p_expires_at,
         checkout_status = case when s.checkout_status in ('initiated', 'pending') then 'pending' else s.checkout_status end,
         financing_status = 'not_started',
         status = 'application_pending'
   where id = p_session_id;

  update public.payments set status = 'pending' where id = s.payment_id and status = 'initiated';
  update public.orders set payment_status = 'pending' where id = s.order_id and payment_status = 'unpaid';

  if v_old <> 'pending' then
    insert into public.araf_session_events (session_id, from_status, to_status, source, note)
    values (p_session_id, v_old, 'pending', 'system', 'Hosted checkout session created; financing is not yet started.');
  end if;
  return jsonb_build_object('checkout_status', 'pending', 'financing_status', 'not_started');
end $$;

revoke all on function public.araf_checkout_started(uuid, text, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.araf_checkout_started(uuid, text, text, text, text, timestamptz) to service_role;

create or replace function public.araf_sync_partner_event(
  p_session_id uuid,
  p_event_id text,
  p_resource_version integer,
  p_checkout_status text,
  p_financing_status text,
  p_vendor_payment_status text,
  p_release_status text,
  p_note text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s public.araf_checkout_sessions;
begin
  select * into s from public.araf_checkout_sessions where id = p_session_id for update;
  if not found then raise exception 'ARAF_SESSION_NOT_FOUND'; end if;
  if coalesce(trim(p_event_id), '') = '' or p_resource_version is null or p_resource_version < 0 then
    raise exception 'ARAF_EVENT_INVALID';
  end if;
  if exists (select 1 from public.araf_session_events where event_id = p_event_id) then
    return jsonb_build_object('status', 'duplicate');
  end if;
  -- Equal versions describe the same ARAF application state (several events share one version), so they apply;
  -- only strictly older versions are stale.
  if p_resource_version < s.resource_version then
    insert into public.araf_session_events (session_id, event_id, resource_version, from_status, to_status, source, note)
    values (s.id, p_event_id, p_resource_version, s.checkout_status, s.checkout_status, 'webhook', 'Ignored stale/out-of-order event.');
    return jsonb_build_object('status', 'stale');
  end if;

  -- Keep the legacy `status` column (read by admin screens) aligned with the new fields. It never becomes
  -- 'settled' here: settlement is only set by the verified settlement path.
  update public.araf_checkout_sessions
     set status = case
           when coalesce(p_financing_status, s.financing_status) = 'declined' then 'declined'
           when coalesce(p_financing_status, s.financing_status) = 'approved' then 'offer_available'
           when coalesce(p_financing_status, s.financing_status) = 'booked' then 'offer_accepted'
           when coalesce(p_checkout_status, s.checkout_status) = 'cancelled' then 'cancelled'
           when coalesce(p_checkout_status, s.checkout_status) = 'expired' then 'expired'
           when coalesce(p_checkout_status, s.checkout_status) = 'failed' then 'failed'
           else 'application_pending'
         end,
         checkout_status = coalesce(p_checkout_status, checkout_status),
         financing_status = coalesce(p_financing_status, financing_status),
         vendor_payment_status = coalesce(p_vendor_payment_status, vendor_payment_status),
         release_status = coalesce(p_release_status, release_status),
         resource_version = p_resource_version,
         last_event_id = p_event_id
   where id = s.id;

  insert into public.araf_session_events (session_id, event_id, resource_version, from_status, to_status, source, note)
  values (s.id, p_event_id, p_resource_version, s.checkout_status, coalesce(p_checkout_status, s.checkout_status), 'webhook', left(p_note, 300));
  -- Deliberately do not confirm payment or authorize fulfilment from checkout/application webhooks.
  return jsonb_build_object('status', 'processed');
end $$;

revoke all on function public.araf_sync_partner_event(uuid, text, integer, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.araf_sync_partner_event(uuid, text, integer, text, text, text, text, text) to service_role;
