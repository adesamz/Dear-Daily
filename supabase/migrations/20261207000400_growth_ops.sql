-- Cultured — subscriptions, corporate/B2B, reviews, wishlists, support, notifications, consents, jobs.

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  status text not null default 'active' check (status in ('active', 'paused', 'cancelled')),
  frequency text not null check (frequency in ('weekly', 'biweekly', 'monthly', 'custom')),
  interval_days int check (interval_days is null or interval_days between 3 and 120),
  next_delivery_date date,
  paused_until date,
  delivery_address jsonb,
  delivery_zone_id uuid references public.delivery_zones(id) on delete set null,
  delivery_slot_id uuid references public.delivery_slots(id) on delete set null,
  -- 'reminder': customer is reminded and places the order; 'auto' requires a valid provider mandate.
  billing_mode text not null default 'reminder' check (billing_mode in ('reminder', 'auto')),
  mandate_reference text,
  notes text,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (frequency <> 'custom' or interval_days is not null),
  check (billing_mode <> 'auto' or mandate_reference is not null)
);
create index subscriptions_next_idx on public.subscriptions(next_delivery_date) where status = 'active';
create trigger subscriptions_updated before update on public.subscriptions for each row execute function public.set_updated_at();

create table public.subscription_items (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  quantity int not null check (quantity between 1 and 999),
  unique (subscription_id, variant_id)
);

create table public.subscription_events (
  id bigint generated always as identity primary key,
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  event text not null check (event in ('created', 'paused', 'resumed', 'skipped', 'cancelled', 'reminder_sent', 'order_placed', 'updated')),
  detail jsonb,
  actor_id uuid,
  created_at timestamptz not null default now()
);

create table public.corporate_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  company_name text not null,
  contact_name text not null,
  email extensions.citext not null,
  phone text not null,
  business_type text check (business_type in ('office', 'hotel', 'restaurant', 'school', 'supermarket', 'events', 'distributor', 'other')),
  expected_monthly_volume text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'suspended')),
  notes text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.quotations (
  id uuid primary key default gen_random_uuid(),
  corporate_account_id uuid references public.corporate_accounts(id) on delete set null,
  company_name text not null,
  email extensions.citext not null,
  phone text,
  requested_items jsonb not null default '[]'::jsonb,
  requested_delivery_date date,
  purchase_order_ref text,
  notes text,
  status text not null default 'requested' check (status in ('requested', 'quoted', 'accepted', 'declined', 'expired')),
  quoted_items jsonb,
  quoted_total_minor bigint,
  valid_until date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger quotations_updated before update on public.quotations for each row execute function public.set_updated_at();

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  author_name text not null,
  rating int not null check (rating between 1 and 5),
  title text,
  body text check (length(body) <= 4000),
  verified_purchase boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  unique (product_id, user_id)
);
create index reviews_product_idx on public.reviews(product_id) where status = 'approved';

-- Reviews can only be submitted for products the user actually received.
create or replace function public.submit_review(p_product_id uuid, p_rating int, p_title text, p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_order uuid;
  v_name text;
  v_id uuid;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED' using errcode = '42501'; end if;
  select o.id into v_order from public.orders o
    join public.order_items oi on oi.order_id = o.id
   where o.user_id = v_uid and oi.product_id = p_product_id and o.fulfilment_status = 'delivered'
   order by o.placed_at desc limit 1;
  if v_order is null then raise exception 'NOT_ELIGIBLE: reviews require a delivered order of this product'; end if;
  select coalesce(nullif(split_part(full_name, ' ', 1), ''), 'Customer') into v_name from public.profiles where id = v_uid;
  insert into public.reviews (product_id, user_id, order_id, author_name, rating, title, body, verified_purchase)
  values (p_product_id, v_uid, v_order, coalesce(v_name, 'Customer'), p_rating, left(p_title, 140), left(p_body, 4000), true)
  returning id into v_id;
  return v_id;
end $$;

create table public.wishlists (
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

create table public.support_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  name text not null check (length(name) between 1 and 120),
  email extensions.citext not null,
  phone text,
  order_number text,
  topic text not null default 'general' check (topic in ('general', 'order', 'delivery', 'payment', 'refund', 'product', 'account', 'corporate', 'data_request')),
  message text not null check (length(message) between 5 and 4000),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved', 'closed')),
  assigned_to uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger support_requests_updated before update on public.support_requests for each row execute function public.set_updated_at();

create table public.marketing_consents (
  id uuid primary key default gen_random_uuid(),
  email extensions.citext,
  phone text,
  user_id uuid references auth.users(id) on delete set null,
  channel text not null check (channel in ('email', 'sms', 'whatsapp')),
  status text not null check (status in ('subscribed', 'unsubscribed')),
  source text not null default 'website',
  unsubscribe_token text not null unique default encode(extensions.gen_random_bytes(16), 'hex'),
  consented_at timestamptz,
  withdrawn_at timestamptz,
  updated_at timestamptz not null default now(),
  check (email is not null or phone is not null)
);
create unique index marketing_consents_email_channel on public.marketing_consents(email, channel) where email is not null;

create table public.notification_templates (
  id uuid primary key default gen_random_uuid(),
  key text not null,
  channel text not null check (channel in ('email', 'sms', 'whatsapp', 'in_app')),
  audience text not null default 'customer' check (audience in ('customer', 'admin')),
  subject text,
  body text not null,
  is_active boolean not null default true,
  is_marketing boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (key, channel)
);

create table public.notification_events (
  id uuid primary key default gen_random_uuid(),
  template_key text not null,
  channel text not null,
  recipient text not null,
  user_id uuid references auth.users(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'skipped')),
  read_at timestamptz,
  attempts int not null default 0,
  error text,
  provider_message_id text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index notification_events_status_idx on public.notification_events(status, created_at);
create index notification_events_user_idx on public.notification_events(user_id, created_at desc) where channel = 'in_app';

create table public.background_jobs (
  id uuid primary key default gen_random_uuid(),
  job_type text not null,
  payload jsonb not null default '{}'::jsonb,
  dedupe_key text unique,
  status text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'failed', 'dead')),
  run_at timestamptz not null default now(),
  attempts int not null default 0,
  max_attempts int not null default 5,
  last_error text,
  locked_at timestamptz,
  locked_by text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index background_jobs_ready_idx on public.background_jobs(run_at) where status in ('queued', 'failed');

create or replace function public.enqueue_job(p_type text, p_payload jsonb, p_dedupe text default null, p_run_at timestamptz default now())
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  insert into public.background_jobs (job_type, payload, dedupe_key, run_at)
  values (p_type, coalesce(p_payload, '{}'::jsonb), p_dedupe, p_run_at)
  on conflict (dedupe_key) do nothing
  returning id into v_id;
  return v_id;
end $$;

-- Claim jobs atomically (SKIP LOCKED). Stale 'running' jobs (>10 min) are reclaimed.
create or replace function public.claim_jobs(p_worker text, p_limit int default 10)
returns setof public.background_jobs language plpgsql security definer set search_path = public as $$
begin
  return query
  update public.background_jobs j
     set status = 'running', locked_at = now(), locked_by = p_worker, attempts = j.attempts + 1
   where j.id in (
     select id from public.background_jobs
      where (status in ('queued', 'failed') and run_at <= now())
         or (status = 'running' and locked_at < now() - interval '10 minutes')
      order by run_at
      limit p_limit
      for update skip locked)
  returning j.*;
end $$;

create or replace function public.finish_job(p_id uuid, p_ok boolean, p_error text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.background_jobs
     set status = case when p_ok then 'succeeded' when attempts >= max_attempts then 'dead' else 'failed' end,
         last_error = left(p_error, 2000),
         run_at = case when p_ok then run_at else now() + (interval '1 minute' * power(2, least(attempts, 8))) end,
         finished_at = case when p_ok then now() else null end,
         locked_at = null, locked_by = null
   where id = p_id;
end $$;

insert into public.notification_templates (key, channel, audience, subject, body) values
  ('order_received', 'email', 'customer', 'We''ve received your order {{order_number}}', 'Hi {{first_name}}, thank you for your order {{order_number}} of {{total}}. We''ll let you know as soon as your payment is confirmed.'),
  ('payment_confirmed', 'email', 'customer', 'Payment confirmed — order {{order_number}}', 'Hi {{first_name}}, your payment of {{total}} for order {{order_number}} is confirmed. We''re getting it ready.'),
  ('payment_failed', 'email', 'customer', 'Payment unsuccessful — order {{order_number}}', 'Hi {{first_name}}, we couldn''t confirm the payment for order {{order_number}}. You can try again from your order page.'),
  ('order_preparing', 'email', 'customer', 'Your order {{order_number}} is being prepared', 'Hi {{first_name}}, we''re preparing order {{order_number}}.'),
  ('order_dispatched', 'email', 'customer', 'Order {{order_number}} is on its way', 'Hi {{first_name}}, order {{order_number}} is out for delivery.'),
  ('order_delivered', 'email', 'customer', 'Order {{order_number}} delivered', 'Hi {{first_name}}, order {{order_number}} has been delivered. Enjoy!'),
  ('order_cancelled', 'email', 'customer', 'Order {{order_number}} cancelled', 'Hi {{first_name}}, order {{order_number}} has been cancelled.'),
  ('refund_initiated', 'email', 'customer', 'Refund initiated — order {{order_number}}', 'Hi {{first_name}}, a refund of {{amount}} for order {{order_number}} has been initiated.'),
  ('subscription_reminder', 'email', 'customer', 'Your next Cultured delivery', 'Hi {{first_name}}, your next subscription delivery is scheduled for {{date}}. Confirm your order to keep it coming.'),
  ('order_received', 'sms', 'customer', null, 'Cultured: order {{order_number}} received. Total {{total}}.'),
  ('payment_confirmed', 'sms', 'customer', null, 'Cultured: payment confirmed for order {{order_number}}.'),
  ('order_dispatched', 'sms', 'customer', null, 'Cultured: order {{order_number}} is out for delivery.'),
  ('admin_new_order', 'email', 'admin', 'New paid order {{order_number}}', 'Order {{order_number}} ({{total}}) has been paid.'),
  ('admin_low_stock', 'email', 'admin', 'Low stock: {{sku}}', '{{product}} ({{sku}}) has {{qty}} sellable units left.'),
  ('admin_near_expiry', 'email', 'admin', 'Near-expiry stock', '{{count}} batches expire within {{days}} days.'),
  ('admin_payment_failed', 'email', 'admin', 'Payment issue on {{order_number}}', '{{reason}}'),
  ('admin_settlement_discrepancy', 'email', 'admin', 'Settlement discrepancy {{reference}}', '{{reason}}'),
  ('admin_delivery_exception', 'email', 'admin', 'Delivery exception on {{order_number}}', '{{reason}}'),
  ('admin_job_failed', 'email', 'admin', 'Background job failed', 'Job {{job_type}} failed permanently: {{error}}');
