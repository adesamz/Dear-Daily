-- Cultured — foundation: extensions, helpers, RBAC, profiles, customers, settings, audit.
-- All timestamps are stored as timestamptz (UTC). Presentation uses Africa/Lagos.
-- Money is stored in integer minor units (kobo for NGN). Never floats.

create extension if not exists citext with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------------------
-- Generic helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create or replace function public.slugify(p text) returns text
language sql immutable as $$
  select trim(both '-' from regexp_replace(lower(coalesce(p, '')), '[^a-z0-9]+', '-', 'g'))
$$;

-- ---------------------------------------------------------------------------
-- RBAC
-- ---------------------------------------------------------------------------
create table public.roles (
  id text primary key check (id ~ '^[a-z_]+$'),
  name text not null,
  description text,
  is_staff boolean not null default true,
  requires_mfa boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.permissions (
  id text primary key check (id ~ '^[a-z_]+\.[a-z_]+$'),
  description text not null
);

create table public.role_permissions (
  role_id text not null references public.roles(id) on delete cascade,
  permission_id text not null references public.permissions(id) on delete cascade,
  primary key (role_id, permission_id)
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  email extensions.citext,
  phone text,
  avatar_url text,
  birthday date,
  deletion_requested_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

create table public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role_id text not null references public.roles(id) on delete restrict,
  granted_by uuid references auth.users(id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (user_id, role_id)
);
create index user_roles_role_idx on public.user_roles(role_id);

-- ---------------------------------------------------------------------------
-- Site settings (key/value, JSON). `is_public` rows are readable by anyone.
-- Secrets are NEVER stored here; they live in environment variables.
-- ---------------------------------------------------------------------------
create table public.site_settings (
  key text primary key check (key ~ '^[a-z_]+$'),
  value jsonb not null default '{}'::jsonb,
  is_public boolean not null default false,
  description text,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
create trigger site_settings_updated before update on public.site_settings
  for each row execute function public.set_updated_at();

create or replace function public.setting(p_key text) returns jsonb
language sql stable security definer set search_path = public as $$
  select value from public.site_settings where key = p_key
$$;

-- ---------------------------------------------------------------------------
-- Authorization helpers.
-- has_permission() is the single source of truth used by RLS and functions.
-- Privileged roles require an MFA (aal2) session when security.require_admin_mfa
-- is true (the default in production).
-- ---------------------------------------------------------------------------
create or replace function public.current_aal() returns text
language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'aal', 'aal1')
$$;

create or replace function public.mfa_required() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (value ->> 'require_admin_mfa')::boolean from public.site_settings where key = 'security'), true)
$$;

create or replace function public.has_permission(p_permission text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return false;
  end if;
  return exists (
    select 1
    from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    left join public.role_permissions rp on rp.role_id = ur.role_id and rp.permission_id = p_permission
    where ur.user_id = v_uid
      and (ur.role_id = 'super_admin' or rp.permission_id is not null)
      and (not r.requires_mfa or not public.mfa_required() or public.current_aal() = 'aal2')
  );
end $$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.user_roles ur join public.roles r on r.id = ur.role_id
    where ur.user_id = auth.uid() and r.is_staff
  )
$$;

create or replace function public.require_permission(p_permission text) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  -- service_role (server-side system processes) bypasses user permission checks.
  -- Trusted server-side callers: the service_role JWT, or a direct database session (migrations, jobs)
  -- that did not come through the API gateway. NOTE: current_user is the function owner inside
  -- SECURITY DEFINER functions, so it must never be used for this check.
  if coalesce(auth.role(), '') = 'service_role' or session_user not in ('authenticator', 'anon', 'authenticated') then
    return;
  end if;
  if not public.has_permission(p_permission) then
    raise exception 'FORBIDDEN: missing permission %', p_permission using errcode = '42501';
  end if;
end $$;

create or replace function public.my_permissions() returns setof text
language sql stable security definer set search_path = public as $$
  select distinct p.id
  from public.user_roles ur
  join public.roles r on r.id = ur.role_id
  join public.permissions p on (ur.role_id = 'super_admin' or exists (
    select 1 from public.role_permissions rp where rp.role_id = ur.role_id and rp.permission_id = p.id))
  where ur.user_id = auth.uid()
    and (not r.requires_mfa or not public.mfa_required() or public.current_aal() = 'aal2')
$$;

-- ---------------------------------------------------------------------------
-- Customers (registered and guest)
-- ---------------------------------------------------------------------------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete set null,
  email extensions.citext not null,
  phone text,
  full_name text,
  is_corporate boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index customers_guest_email_uidx on public.customers(email) where user_id is null;
create index customers_email_idx on public.customers(email);
create trigger customers_updated before update on public.customers
  for each row execute function public.set_updated_at();

create table public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  label text not null default 'Home',
  recipient_name text,
  phone text,
  state text not null,
  city text not null,
  street text not null,
  landmark text,
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);
create index customer_addresses_customer_idx on public.customer_addresses(customer_id);

-- New auth user -> profile + customer record (links an existing guest customer by email).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, phone)
  values (new.id, new.email, new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'phone')
  on conflict (id) do nothing;

  update public.customers set user_id = new.id
   where user_id is null and email = new.email;
  if not found then
    insert into public.customers (user_id, email, full_name, phone)
    values (new.id, coalesce(new.email, new.id::text || '@users.invalid'),
            new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'phone')
    on conflict (user_id) do nothing;
  end if;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Audit log (append-only)
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  actor_role text,
  action text not null,
  entity_type text not null,
  entity_id text,
  before jsonb,
  after jsonb,
  context jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_entity_idx on public.audit_logs(entity_type, entity_id);
create index audit_logs_created_idx on public.audit_logs(created_at desc);
create index audit_logs_actor_idx on public.audit_logs(actor_id);

create or replace function public.prevent_mutation() returns trigger
language plpgsql as $$
begin
  raise exception 'IMMUTABLE: % rows cannot be modified', tg_table_name;
end $$;

create trigger audit_logs_immutable before update or delete on public.audit_logs
  for each row execute function public.prevent_mutation();

create or replace function public.write_audit(
  p_action text, p_entity_type text, p_entity_id text,
  p_before jsonb default null, p_after jsonb default null, p_context jsonb default null
) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, before, after, context)
  values (auth.uid(), coalesce(auth.role(), current_user), p_action, p_entity_type, p_entity_id, p_before, p_after, p_context);
end $$;

-- Generic row-change audit trigger. Columns listed in TG_ARGV are redacted.
create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_before jsonb;
  v_after jsonb;
  v_col text;
  v_id text;
begin
  if tg_op <> 'INSERT' then v_before := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_after := to_jsonb(new); end if;
  if tg_nargs > 0 then
    foreach v_col in array tg_argv loop
      if v_before ? v_col then v_before := jsonb_set(v_before, array[v_col], '"[redacted]"'); end if;
      if v_after ? v_col then v_after := jsonb_set(v_after, array[v_col], '"[redacted]"'); end if;
    end loop;
  end if;
  if tg_op = 'UPDATE' and v_before - 'updated_at' = v_after - 'updated_at' then
    return new;
  end if;
  v_id := coalesce(v_after ->> 'id', v_before ->> 'id', v_after ->> 'key', v_before ->> 'key');
  insert into public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, before, after)
  values (auth.uid(), coalesce(auth.role(), current_user), lower(tg_op), tg_table_name, v_id, v_before, v_after);
  return coalesce(new, old);
end $$;

create trigger audit_site_settings after insert or update or delete on public.site_settings
  for each row execute function public.audit_row();
create trigger audit_user_roles after insert or update or delete on public.user_roles
  for each row execute function public.audit_row();
create trigger audit_role_permissions after insert or update or delete on public.role_permissions
  for each row execute function public.audit_row();

-- ---------------------------------------------------------------------------
-- Reference data: roles & permissions (safe to ship to every environment)
-- ---------------------------------------------------------------------------
insert into public.roles (id, name, description, is_staff, requires_mfa) values
  ('super_admin', 'Super Admin', 'Full authorised business management.', true, true),
  ('operations_manager', 'Operations Manager', 'Orders, fulfilment and operational reports.', true, true),
  ('catalogue_manager', 'Catalogue Manager', 'Products, images, categories and pricing.', true, true),
  ('inventory_officer', 'Inventory Officer', 'Stock, batches and inventory movements.', true, true),
  ('finance_officer', 'Finance Officer', 'Payments, reconciliation and authorised refunds.', true, true),
  ('marketing_officer', 'Marketing Officer', 'Campaigns, promotions and website content.', true, true),
  ('customer_support', 'Customer Support', 'Customer enquiries and permitted order assistance.', true, true),
  ('delivery_personnel', 'Delivery Personnel', 'Assigned delivery tasks only.', true, false);

insert into public.permissions (id, description) values
  ('dashboard.view', 'View the admin overview dashboard'),
  ('products.read', 'View products in admin'),
  ('products.write', 'Create and edit products, variants and images'),
  ('products.publish', 'Publish, unpublish and archive products'),
  ('pricing.write', 'Change prices and schedule price changes'),
  ('categories.write', 'Manage categories, collections and attributes'),
  ('media.write', 'Upload and manage media'),
  ('inventory.read', 'View inventory'),
  ('inventory.write', 'Receive, adjust and write off stock'),
  ('orders.read', 'View orders'),
  ('orders.write', 'Update fulfilment and add notes'),
  ('orders.cancel', 'Cancel eligible orders'),
  ('customers.read', 'View customer records'),
  ('payments.read', 'View payments and reconciliation'),
  ('payments.verify', 'Verify manual bank transfers'),
  ('payments.configure', 'Enable, disable and reorder payment methods'),
  ('refunds.request', 'Request refunds'),
  ('refunds.approve', 'Approve and process refunds'),
  ('araf.read', 'View ARAF financing transactions'),
  ('araf.configure', 'Configure ARAF eligibility rules'),
  ('delivery.manage', 'Configure delivery zones and slots, assign deliveries'),
  ('delivery.perform', 'Perform assigned deliveries'),
  ('subscriptions.manage', 'Manage customer subscriptions'),
  ('marketing.manage', 'Manage coupons, campaigns and consents'),
  ('content.write', 'Edit website content and publish pages'),
  ('reports.view', 'View reports'),
  ('reports.export', 'Export reports'),
  ('users.manage', 'Invite staff and manage roles'),
  ('settings.write', 'Change store settings'),
  ('integrations.manage', 'Manage integrations'),
  ('audit.read', 'Read audit logs'),
  ('support.manage', 'Handle support requests'),
  ('corporate.manage', 'Manage corporate accounts and quotations');

insert into public.role_permissions (role_id, permission_id)
select r, p from (values
  ('operations_manager', 'dashboard.view'), ('operations_manager', 'orders.read'), ('operations_manager', 'orders.write'),
  ('operations_manager', 'orders.cancel'), ('operations_manager', 'customers.read'), ('operations_manager', 'inventory.read'),
  ('operations_manager', 'delivery.manage'), ('operations_manager', 'reports.view'), ('operations_manager', 'subscriptions.manage'),
  ('operations_manager', 'products.read'), ('operations_manager', 'payments.read'), ('operations_manager', 'refunds.request'),
  ('operations_manager', 'support.manage'), ('operations_manager', 'corporate.manage'),
  ('catalogue_manager', 'dashboard.view'), ('catalogue_manager', 'products.read'), ('catalogue_manager', 'products.write'),
  ('catalogue_manager', 'products.publish'), ('catalogue_manager', 'pricing.write'), ('catalogue_manager', 'categories.write'),
  ('catalogue_manager', 'media.write'), ('catalogue_manager', 'inventory.read'),
  ('inventory_officer', 'dashboard.view'), ('inventory_officer', 'products.read'), ('inventory_officer', 'inventory.read'),
  ('inventory_officer', 'inventory.write'),
  ('finance_officer', 'dashboard.view'), ('finance_officer', 'orders.read'), ('finance_officer', 'payments.read'),
  ('finance_officer', 'payments.verify'), ('finance_officer', 'refunds.request'), ('finance_officer', 'refunds.approve'),
  ('finance_officer', 'araf.read'), ('finance_officer', 'reports.view'), ('finance_officer', 'reports.export'),
  ('finance_officer', 'customers.read'),
  ('marketing_officer', 'dashboard.view'), ('marketing_officer', 'marketing.manage'), ('marketing_officer', 'content.write'),
  ('marketing_officer', 'media.write'), ('marketing_officer', 'products.read'), ('marketing_officer', 'reports.view'),
  ('customer_support', 'orders.read'), ('customer_support', 'customers.read'), ('customer_support', 'support.manage'),
  ('customer_support', 'products.read'), ('customer_support', 'subscriptions.manage'),
  ('delivery_personnel', 'delivery.perform')
) as t(r, p);

-- Default settings that are safe in every environment. Business values are edited in admin.
insert into public.site_settings (key, value, is_public, description) values
  ('brand', jsonb_build_object(
      'name', 'Cultured', 'tagline', 'A little joy in every spoonful',
      'logo_url', null, 'favicon_url', null,
      'colors', jsonb_build_object(
        'cream', '#FFF9F1', 'plum', '#43283D', 'blush', '#FBE5E7', 'pistachio', '#DCE8BE',
        'berry', '#C65678', 'sage', '#547A59', 'white', '#FFFFFF', 'charcoal', '#292524'),
      'typography', 'editorial'), true, 'Brand identity and colours'),
  ('announcement', jsonb_build_object('enabled', false, 'messages', jsonb_build_array()), true, 'Announcement bar'),
  ('contact', jsonb_build_object('email', null, 'phone', null, 'whatsapp', null, 'address', null, 'hours', null), true, 'Contact details'),
  ('social', jsonb_build_object('instagram', null, 'tiktok', null, 'x', null, 'facebook', null), true, 'Social links'),
  ('seo', jsonb_build_object('title', 'Cultured', 'description', 'Fresh, cultured yoghurt delivered.', 'og_image', null), true, 'Default SEO'),
  ('commerce', jsonb_build_object(
      'currency', 'NGN', 'reservation_minutes', 30, 'guest_checkout', true,
      'min_shelf_life_days', 1, 'subscriptions_enabled', false, 'corporate_enabled', false,
      'reviews_enabled', true, 'wishlist_enabled', true), true, 'Commerce behaviour'),
  ('tax', jsonb_build_object('enabled', false, 'rate_bp', 750, 'label', 'VAT', 'inclusive', true), true, 'Tax configuration'),
  ('bank_transfer', jsonb_build_object('bank_name', null, 'account_name', null, 'account_number', null,
      'instructions', 'Use your order number as the transfer narration.', 'expiry_hours', 24), true, 'Bank transfer details'),
  ('araf', jsonb_build_object('display', false, 'min_order_minor', 5000000, 'max_order_minor', null,
      'eligible_category_ids', jsonb_build_array(), 'eligible_product_ids', jsonb_build_array(),
      'disclosure', 'Pay with ARAF is an alternative financing option provided by ARAF. Eligibility, terms and approval are determined by ARAF. An approved application does not complete your purchase until ARAF settles the payment.'),
      true, 'Pay with ARAF eligibility'),
  ('security', jsonb_build_object('require_admin_mfa', true), false, 'Security policy'),
  ('notifications', jsonb_build_object('admin_email', null, 'low_stock_threshold', 10, 'near_expiry_days', 3), false, 'Notification routing');
