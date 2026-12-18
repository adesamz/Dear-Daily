-- Pay with ARAF "submitted": the customer's checkout reached Pay with ARAF and the application was submitted
-- (event application.submitted). It is an open application, not an approval and not a payment.

alter table public.araf_checkout_sessions drop constraint if exists araf_checkout_sessions_status_check;
alter table public.araf_checkout_sessions add constraint araf_checkout_sessions_status_check check (status in (
  'initiated', 'application_pending', 'application_in_progress', 'submitted', 'under_review', 'offer_available',
  'offer_accepted', 'declined', 'settlement_pending', 'settled', 'failed', 'expired', 'cancelled', 'reversed'));

-- Same transitions as before, plus those into and out of 'submitted'.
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
    ('settled', 'reversed'),
    -- submitted
    ('initiated', 'submitted'), ('application_pending', 'submitted'), ('application_in_progress', 'submitted'),
    ('submitted', 'under_review'), ('submitted', 'offer_available'), ('submitted', 'offer_accepted'), ('submitted', 'declined'),
    ('submitted', 'cancelled'), ('submitted', 'expired'), ('submitted', 'failed'))
$$;

-- Expire unpaid orders whose reservation has lapsed. A submitted Pay with ARAF application is open, so its order
-- is kept (like under_review / offer_accepted / settlement_pending) until the ARAF session itself expires.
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
                                and s.status in ('submitted', 'under_review', 'offer_accepted', 'settlement_pending')
                                and (s.expires_at is null or s.expires_at > now()))
            for update skip locked loop
    perform public._cancel_order(r.id, 'Payment window expired', true);
    update public.payments set status = 'expired' where order_id = r.id and status in ('initiated', 'pending', 'abandoned');
    n := n + 1;
  end loop;
  return n;
end $$;
