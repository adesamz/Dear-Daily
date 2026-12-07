-- Cultured — inventory (batch / FEFO), delivery, carts, orders, coupons, payments, ARAF, refunds.

-- ---------------------------------------------------------------------------
-- Inventory
-- ---------------------------------------------------------------------------
create table public.inventory_locations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique,
  address text,
  state text,
  city text,
  is_active boolean not null default true,
  is_pickup_point boolean not null default false,
  pickup_instructions text,
  has_cold_storage boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.inventory_batches (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  location_id uuid not null references public.inventory_locations(id) on delete restrict,
  batch_number text not null,
  manufactured_on date,
  received_on date not null default (now() at time zone 'Africa/Lagos')::date,
  expires_on date,
  qty_received int not null check (qty_received >= 0),
  qty_available int not null default 0 check (qty_available >= 0),
  qty_reserved int not null default 0 check (qty_reserved >= 0),
  qty_sold int not null default 0 check (qty_sold >= 0),
  qty_damaged int not null default 0 check (qty_damaged >= 0),
  qty_expired int not null default 0 check (qty_expired >= 0),
  qty_adjusted int not null default 0,
  unit_cost_minor bigint check (unit_cost_minor is null or unit_cost_minor >= 0),
  supplier text,
  storage_requirements text,
  quality_status text not null default 'released' check (quality_status in ('released', 'quarantine', 'rejected')),
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (variant_id, location_id, batch_number),
  check (manufactured_on is null or expires_on is null or expires_on >= manufactured_on),
  -- conservation of units
  check (qty_available + qty_reserved + qty_sold + qty_damaged + qty_expired = qty_received + qty_adjusted)
);
create index inventory_batches_fefo_idx on public.inventory_batches(variant_id, expires_on nulls last, received_on)
  where quality_status = 'released' and qty_available > 0;
create index inventory_batches_expiry_idx on public.inventory_batches(expires_on) where qty_available > 0 or qty_reserved > 0;
create trigger inventory_batches_updated before update on public.inventory_batches for each row execute function public.set_updated_at();

create table public.inventory_movements (
  id bigint generated always as identity primary key,
  batch_id uuid references public.inventory_batches(id) on delete restrict,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  movement_type text not null check (movement_type in ('receive', 'reserve', 'release', 'sale', 'adjust', 'damage', 'expire', 'return', 'quality_hold', 'quality_release')),
  quantity int not null,
  reference_type text,
  reference_id text,
  reason text,
  actor_id uuid,
  created_at timestamptz not null default now()
);
create index inventory_movements_variant_idx on public.inventory_movements(variant_id, created_at desc);
create index inventory_movements_batch_idx on public.inventory_movements(batch_id);
create trigger inventory_movements_immutable before update or delete on public.inventory_movements
  for each row execute function public.prevent_mutation();

-- Sellable stock: released, unexpired (with minimum remaining shelf life), active location.
create or replace function public.sellable_qty(p_variant_id uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(b.qty_available), 0)::int
    from public.inventory_batches b
    join public.inventory_locations l on l.id = b.location_id and l.is_active
   where b.variant_id = p_variant_id
     and b.quality_status = 'released'
     and (b.expires_on is null or b.expires_on >= (now() at time zone 'Africa/Lagos')::date
          + coalesce((public.setting('commerce') ->> 'min_shelf_life_days')::int, 1))
$$;

-- ---------------------------------------------------------------------------
-- Delivery configuration
-- ---------------------------------------------------------------------------
create table public.delivery_zones (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  state text not null,
  cities text[] not null default '{}',
  fee_minor bigint not null check (fee_minor >= 0),
  free_delivery_threshold_minor bigint check (free_delivery_threshold_minor is null or free_delivery_threshold_minor > 0),
  min_order_minor bigint not null default 0 check (min_order_minor >= 0),
  lead_days int not null default 0 check (lead_days between 0 and 30),
  same_day_available boolean not null default false,
  same_day_cutoff time,
  supports_cold_chain boolean not null default true,
  daily_capacity int check (daily_capacity is null or daily_capacity > 0),
  is_active boolean not null default false,
  position int not null default 0,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger delivery_zones_updated before update on public.delivery_zones for each row execute function public.set_updated_at();

create table public.delivery_slots (
  id uuid primary key default gen_random_uuid(),
  zone_id uuid references public.delivery_zones(id) on delete cascade,
  label text not null,
  start_time time not null,
  end_time time not null,
  days_of_week int[] not null default '{1,2,3,4,5,6}' check (days_of_week <@ '{0,1,2,3,4,5,6}'),
  capacity int check (capacity is null or capacity > 0),
  cutoff_minutes int not null default 120 check (cutoff_minutes >= 0),
  is_active boolean not null default true,
  position int not null default 0,
  check (end_time > start_time)
);

-- ---------------------------------------------------------------------------
-- Coupons
-- ---------------------------------------------------------------------------
create table public.coupons (
  id uuid primary key default gen_random_uuid(),
  code extensions.citext not null unique check (code ~ '^[A-Za-z0-9_-]{3,32}$'),
  description text,
  discount_type text not null check (discount_type in ('percentage', 'fixed', 'free_delivery')),
  value bigint not null default 0 check (value >= 0),             -- basis points for percentage, minor units for fixed
  min_subtotal_minor bigint not null default 0,
  max_discount_minor bigint,
  starts_at timestamptz,
  ends_at timestamptz,
  usage_limit int check (usage_limit is null or usage_limit > 0),
  per_customer_limit int check (per_customer_limit is null or per_customer_limit > 0),
  first_order_only boolean not null default false,
  eligible_category_ids uuid[] not null default '{}',
  eligible_product_ids uuid[] not null default '{}',
  applies_to_sale_items boolean not null default true,
  is_active boolean not null default true,
  times_used int not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (discount_type <> 'percentage' or value between 1 and 10000),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);

-- ---------------------------------------------------------------------------
-- Carts (server-side; guest carts keyed by an opaque httpOnly cookie token)
-- ---------------------------------------------------------------------------
create table public.carts (
  id uuid primary key default gen_random_uuid(),
  token text unique,
  user_id uuid unique references auth.users(id) on delete cascade,
  coupon_code text,
  status text not null default 'open' check (status in ('open', 'converted', 'abandoned')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (token is not null or user_id is not null)
);
create trigger carts_updated before update on public.carts for each row execute function public.set_updated_at();

create table public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts(id) on delete cascade,
  variant_id uuid not null references public.product_variants(id) on delete cascade,
  quantity int not null check (quantity between 1 and 999),
  options jsonb not null default '{}'::jsonb,
  options_hash text not null default '',
  saved_for_later boolean not null default false,
  created_at timestamptz not null default now(),
  unique (cart_id, variant_id, options_hash, saved_for_later)
);

-- ---------------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------------
create sequence public.order_number_seq start 1001;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  tracking_token text not null unique default encode(extensions.gen_random_bytes(18), 'hex'),
  idempotency_key text not null unique check (length(idempotency_key) between 16 and 128),
  customer_id uuid references public.customers(id) on delete set null,
  user_id uuid references auth.users(id) on delete set null,
  full_name text not null,
  email extensions.citext not null,
  phone text not null,
  fulfilment_method text not null check (fulfilment_method in ('delivery', 'pickup')),
  delivery_address jsonb,
  delivery_zone_id uuid references public.delivery_zones(id) on delete set null,
  delivery_slot_id uuid references public.delivery_slots(id) on delete set null,
  delivery_date date,
  pickup_location_id uuid references public.inventory_locations(id) on delete set null,
  delivery_instructions text,
  currency char(3) not null default 'NGN',
  subtotal_minor bigint not null check (subtotal_minor >= 0),
  discount_minor bigint not null default 0 check (discount_minor >= 0),
  delivery_fee_minor bigint not null default 0 check (delivery_fee_minor >= 0),
  tax_minor bigint not null default 0 check (tax_minor >= 0),
  total_minor bigint not null check (total_minor >= 0),
  refunded_minor bigint not null default 0 check (refunded_minor >= 0),
  coupon_id uuid references public.coupons(id) on delete set null,
  coupon_code text,
  payment_method text not null,
  payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid', 'pending', 'paid', 'failed', 'expired', 'partially_refunded', 'refunded')),
  fulfilment_status text not null default 'pending_payment'
    check (fulfilment_status in ('pending_payment', 'payment_confirmed', 'preparing', 'packed', 'ready_for_pickup',
                                 'ready_for_dispatch', 'out_for_delivery', 'delivered', 'cancelled', 'failed_delivery',
                                 'returned', 'refunded')),
  requires_attention boolean not null default false,
  attention_reason text,
  environment text not null default 'test' check (environment in ('test', 'live')),
  reservation_expires_at timestamptz,
  placed_at timestamptz not null default now(),
  paid_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (total_minor = subtotal_minor - discount_minor + delivery_fee_minor + tax_minor),
  check (refunded_minor <= total_minor),
  check (fulfilment_method <> 'delivery' or (delivery_address is not null and delivery_zone_id is not null)),
  check (fulfilment_method <> 'pickup' or pickup_location_id is not null)
);
create index orders_user_idx on public.orders(user_id, placed_at desc);
create index orders_customer_idx on public.orders(customer_id);
create index orders_email_idx on public.orders(email);
create index orders_status_idx on public.orders(fulfilment_status, placed_at desc);
create index orders_payment_status_idx on public.orders(payment_status, placed_at desc);
create index orders_paid_at_idx on public.orders(paid_at) where paid_at is not null;
create trigger orders_updated before update on public.orders for each row execute function public.set_updated_at();

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  variant_id uuid references public.product_variants(id) on delete set null,
  category_id uuid,
  product_name text not null,
  variant_name text not null,
  sku text not null,
  image_url text,
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  unit_cost_minor bigint,
  quantity int not null check (quantity > 0),
  line_total_minor bigint not null check (line_total_minor >= 0),
  discount_minor bigint not null default 0 check (discount_minor >= 0),
  options jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  check (line_total_minor = unit_price_minor * quantity)
);
create index order_items_order_idx on public.order_items(order_id);
create index order_items_variant_idx on public.order_items(variant_id);
-- Price snapshots are immutable once written.
create trigger order_items_immutable before update on public.order_items
  for each row execute function public.prevent_mutation();

create table public.order_status_history (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  kind text not null check (kind in ('fulfilment', 'payment')),
  from_status text,
  to_status text not null,
  note text,
  actor_id uuid,
  created_at timestamptz not null default now()
);
create index order_status_history_order_idx on public.order_status_history(order_id, created_at);

create table public.order_notes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  body text not null check (length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);

create table public.stock_reservations (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  batch_id uuid not null references public.inventory_batches(id) on delete restrict,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  quantity int not null check (quantity > 0),
  status text not null default 'active' check (status in ('active', 'committed', 'released', 'returned')),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index stock_reservations_order_idx on public.stock_reservations(order_id);
create index stock_reservations_active_idx on public.stock_reservations(expires_at) where status = 'active';

create table public.coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.coupons(id) on delete cascade,
  order_id uuid not null unique references public.orders(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null,
  email extensions.citext not null,
  amount_minor bigint not null,
  created_at timestamptz not null default now()
);
create index coupon_redemptions_coupon_email_idx on public.coupon_redemptions(coupon_id, email);

-- ---------------------------------------------------------------------------
-- Deliveries
-- ---------------------------------------------------------------------------
create table public.deliveries (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  zone_id uuid references public.delivery_zones(id) on delete set null,
  slot_id uuid references public.delivery_slots(id) on delete set null,
  scheduled_date date,
  status text not null default 'pending' check (status in ('pending', 'assigned', 'collected', 'out_for_delivery', 'delivered', 'failed', 'returned', 'cancelled')),
  proof_path text,
  recipient_name text,
  failure_reason text,
  collected_at timestamptz,
  dispatched_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index deliveries_date_idx on public.deliveries(scheduled_date, status);
create trigger deliveries_updated before update on public.deliveries for each row execute function public.set_updated_at();

create table public.delivery_assignments (
  id uuid primary key default gen_random_uuid(),
  delivery_id uuid not null references public.deliveries(id) on delete cascade,
  courier_id uuid not null references auth.users(id) on delete cascade,
  assigned_by uuid references auth.users(id) on delete set null,
  is_active boolean not null default true,
  assigned_at timestamptz not null default now()
);
create unique index delivery_assignments_one_active on public.delivery_assignments(delivery_id) where is_active;
create index delivery_assignments_courier_idx on public.delivery_assignments(courier_id) where is_active;

-- ---------------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------------
create table public.payment_providers (
  id text primary key check (id ~ '^[a-z_]+$'),
  display_name text not null,
  description text,
  kind text not null check (kind in ('gateway', 'manual', 'financing')),
  is_enabled boolean not null default false,
  position int not null default 0,
  environment text not null default 'test' check (environment in ('test', 'live')),
  supports_refunds boolean not null default false,
  min_order_minor bigint,
  max_order_minor bigint,
  public_config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create trigger payment_providers_updated before update on public.payment_providers for each row execute function public.set_updated_at();

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  provider text not null references public.payment_providers(id),
  reference text not null unique,
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null default 'NGN',
  status text not null default 'initiated'
    check (status in ('initiated', 'pending', 'success', 'failed', 'abandoned', 'expired', 'reversed', 'amount_mismatch')),
  environment text not null check (environment in ('test', 'live')),
  provider_transaction_id text,
  channel text,
  paid_amount_minor bigint,
  failure_reason text,
  receipt_path text,
  metadata jsonb not null default '{}'::jsonb,
  verified_at timestamptz,
  verified_by uuid references auth.users(id) on delete set null,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payments_order_idx on public.payments(order_id);
create index payments_status_idx on public.payments(status, created_at desc);
create unique index payments_one_success_per_order on public.payments(order_id) where status = 'success';
create trigger payments_updated before update on public.payments for each row execute function public.set_updated_at();

create table public.payment_attempts (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid references public.payments(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  provider text not null,
  idempotency_key text not null unique,
  operation text not null check (operation in ('initialize', 'verify', 'refund', 'reconcile')),
  status text not null,
  http_status int,
  response_redacted jsonb,
  created_at timestamptz not null default now()
);

create table public.payment_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  event_id text not null,
  event_type text,
  reference text,
  signature_valid boolean not null,
  payload_redacted jsonb,
  process_status text not null default 'received' check (process_status in ('received', 'processed', 'ignored', 'failed')),
  error text,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (provider, event_id)
);
create index payment_events_reference_idx on public.payment_events(reference);

create table public.payment_reconciliations (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid references public.payments(id) on delete cascade,
  provider text not null,
  reference text,
  expected_amount_minor bigint,
  provider_amount_minor bigint,
  expected_currency char(3),
  provider_currency char(3),
  provider_status text,
  result text not null check (result in ('matched', 'amount_mismatch', 'currency_mismatch', 'status_mismatch', 'missing_at_provider', 'missing_locally')),
  notes text,
  resolved_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  checked_at timestamptz not null default now()
);
create index payment_reconciliations_open_idx on public.payment_reconciliations(checked_at desc) where resolved_at is null and result <> 'matched';

create table public.araf_checkout_sessions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  payment_id uuid not null unique references public.payments(id) on delete restrict,
  external_session_id text unique,
  environment text not null check (environment in ('sandbox', 'production')),
  status text not null default 'initiated' check (status in (
    'initiated', 'application_pending', 'application_in_progress', 'under_review', 'offer_available',
    'offer_accepted', 'declined', 'settlement_pending', 'settled', 'failed', 'expired', 'cancelled', 'reversed')),
  checkout_url text,
  offer_summary jsonb,
  decision_at timestamptz,
  settlement_reference text,
  settlement_amount_minor bigint,
  settled_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger araf_sessions_updated before update on public.araf_checkout_sessions for each row execute function public.set_updated_at();

create table public.araf_session_events (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.araf_checkout_sessions(id) on delete cascade,
  from_status text,
  to_status text not null,
  source text not null check (source in ('webhook', 'poll', 'simulator', 'admin', 'system')),
  note text,
  created_at timestamptz not null default now()
);

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  payment_id uuid not null references public.payments(id) on delete restrict,
  amount_minor bigint not null check (amount_minor > 0),
  reason text not null,
  status text not null default 'requested' check (status in ('requested', 'approved', 'processing', 'succeeded', 'failed', 'rejected')),
  method text not null default 'provider' check (method in ('provider', 'manual_transfer')),
  provider_refund_id text,
  requested_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  failure_reason text,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);
create index refunds_order_idx on public.refunds(order_id);

create trigger audit_orders after update on public.orders for each row execute function public.audit_row();
create trigger audit_payments after insert or update on public.payments for each row execute function public.audit_row();
create trigger audit_refunds after insert or update on public.refunds for each row execute function public.audit_row();
create trigger audit_coupons after insert or update or delete on public.coupons for each row execute function public.audit_row();
create trigger audit_delivery_zones after insert or update or delete on public.delivery_zones for each row execute function public.audit_row();
create trigger audit_payment_providers after insert or update or delete on public.payment_providers for each row execute function public.audit_row();
create trigger audit_inventory_batches after insert or delete on public.inventory_batches for each row execute function public.audit_row();

insert into public.payment_providers (id, display_name, description, kind, is_enabled, position, supports_refunds) values
  ('paystack', 'Card, bank or USSD (Paystack)', 'Pay securely with Paystack.', 'gateway', false, 1, true),
  ('flutterwave', 'Card, bank or USSD (Flutterwave)', 'Pay securely with Flutterwave.', 'gateway', false, 2, true),
  ('bank_transfer', 'Bank transfer', 'Transfer to our business account. Your order is confirmed once we verify the transfer.', 'manual', false, 3, false),
  ('araf', 'Pay with ARAF', 'Alternative financing by ARAF, subject to ARAF eligibility and approval.', 'financing', false, 4, false);
