-- Cultured — media library, catalogue (category-agnostic), CMS.

create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  bucket text not null default 'media',
  path text not null,
  url text not null,
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif', 'image/svg+xml', 'video/mp4')),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 15728640),
  width int,
  height int,
  alt text,
  folder text not null default 'general',
  source text not null default 'upload' check (source in ('upload', 'canva', 'generated', 'stock', 'business_photo')),
  is_placeholder boolean not null default false,
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (bucket, path)
);
create index media_assets_folder_idx on public.media_assets(folder) where deleted_at is null;
create index media_assets_alt_trgm on public.media_assets using gin (alt extensions.gin_trgm_ops);

create or replace function public.immutable_tags_text(p text[]) returns text
language sql immutable as $$ select coalesce(array_to_string(p, ' '), '') $$;

create table public.brands (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  created_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.categories(id) on delete restrict,
  name text not null,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text,
  image_url text,
  accent_color text check (accent_color is null or accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  position int not null default 0,
  is_active boolean not null default false,
  seo jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (parent_id is null or parent_id <> id)
);
create index categories_parent_idx on public.categories(parent_id);
create trigger categories_updated before update on public.categories for each row execute function public.set_updated_at();

create table public.product_attributes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  input_type text not null default 'select' check (input_type in ('select', 'multiselect', 'text', 'number', 'boolean')),
  is_variant_axis boolean not null default false,
  is_filterable boolean not null default true,
  unit text,
  position int not null default 0,
  created_at timestamptz not null default now()
);

create table public.attribute_values (
  id uuid primary key default gen_random_uuid(),
  attribute_id uuid not null references public.product_attributes(id) on delete cascade,
  value text not null,
  slug text not null,
  swatch_color text check (swatch_color is null or swatch_color ~ '^#[0-9A-Fa-f]{6}$'),
  image_url text,
  description text,
  position int not null default 0,
  unique (attribute_id, slug)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(name) between 2 and 160),
  short_description text,
  description text,
  category_id uuid references public.categories(id) on delete restrict,
  brand_id uuid references public.brands(id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'active', 'archived')),
  product_type text not null default 'standard' check (product_type in ('standard', 'bundle')),
  bundle_config jsonb,
  is_featured boolean not null default false,
  featured_position int,
  ingredients text,
  allergens text,
  nutrition jsonb,
  storage_instructions text,
  shelf_life text,
  requires_cold_chain boolean not null default false,
  min_order_qty int not null default 1 check (min_order_qty >= 1),
  max_order_qty int check (max_order_qty is null or max_order_qty >= min_order_qty),
  content_sections jsonb not null default '[]'::jsonb,
  seo jsonb not null default '{}'::jsonb,
  tags text[] not null default '{}',
  araf_eligible boolean not null default false,
  subscription_eligible boolean not null default false,
  is_demo boolean not null default false,
  published_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search tsvector generated always as (
    setweight(to_tsvector('simple'::regconfig, coalesce(name, '')), 'A') ||
    setweight(to_tsvector('simple'::regconfig, coalesce(short_description, '')), 'B') ||
    setweight(to_tsvector('simple'::regconfig, public.immutable_tags_text(tags)), 'B') ||
    setweight(to_tsvector('simple'::regconfig, coalesce(description, '')), 'C')
  ) stored,
  check (product_type <> 'bundle' or bundle_config is not null),
  check (status <> 'active' or category_id is not null)
);
create index products_category_idx on public.products(category_id) where status = 'active';
create index products_status_idx on public.products(status);
create index products_search_idx on public.products using gin (search);
create index products_name_trgm on public.products using gin (name extensions.gin_trgm_ops);
create trigger products_updated before update on public.products for each row execute function public.set_updated_at();

create table public.product_attribute_values (
  product_id uuid not null references public.products(id) on delete cascade,
  attribute_value_id uuid not null references public.attribute_values(id) on delete cascade,
  primary key (product_id, attribute_value_id)
);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  sku text not null unique,
  name text not null,
  price_minor bigint not null check (price_minor >= 0),
  compare_at_price_minor bigint check (compare_at_price_minor is null or compare_at_price_minor > price_minor),
  cost_minor bigint check (cost_minor is null or cost_minor >= 0),
  currency char(3) not null default 'NGN',
  weight_grams int,
  volume_ml int,
  position int not null default 0,
  is_active boolean not null default true,
  track_inventory boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index product_variants_product_idx on public.product_variants(product_id);
create trigger product_variants_updated before update on public.product_variants for each row execute function public.set_updated_at();

create table public.variant_attribute_values (
  variant_id uuid not null references public.product_variants(id) on delete cascade,
  attribute_value_id uuid not null references public.attribute_values(id) on delete cascade,
  primary key (variant_id, attribute_value_id)
);

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  media_id uuid references public.media_assets(id) on delete set null,
  url text not null,
  alt text not null default '',
  position int not null default 0,
  is_featured boolean not null default false,
  is_placeholder boolean not null default false,
  created_at timestamptz not null default now()
);
create index product_images_product_idx on public.product_images(product_id, position);
create unique index product_images_one_featured on public.product_images(product_id) where is_featured;

-- Fixed bundle components (bundles with a fixed composition).
create table public.bundle_components (
  bundle_product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  quantity int not null check (quantity > 0),
  primary key (bundle_product_id, variant_id)
);

create table public.product_price_history (
  id bigint generated always as identity primary key,
  variant_id uuid not null references public.product_variants(id) on delete cascade,
  old_price_minor bigint,
  new_price_minor bigint not null,
  old_compare_at_minor bigint,
  new_compare_at_minor bigint,
  status text not null default 'applied' check (status in ('applied', 'scheduled', 'cancelled')),
  effective_at timestamptz not null default now(),
  reason text,
  changed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index product_price_history_variant_idx on public.product_price_history(variant_id, created_at desc);
create index product_price_history_scheduled_idx on public.product_price_history(effective_at) where status = 'scheduled';

create or replace function public.track_price_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.price_minor is distinct from old.price_minor
     or new.compare_at_price_minor is distinct from old.compare_at_price_minor then
    insert into public.product_price_history (variant_id, old_price_minor, new_price_minor, old_compare_at_minor, new_compare_at_minor, changed_by)
    values (new.id, case when tg_op = 'UPDATE' then old.price_minor end, new.price_minor,
            case when tg_op = 'UPDATE' then old.compare_at_price_minor end, new.compare_at_price_minor, auth.uid());
  end if;
  return new;
end $$;
create trigger product_variants_price_history after insert or update of price_minor, compare_at_price_minor
  on public.product_variants for each row execute function public.track_price_change();

-- Apply scheduled price changes whose time has come (run by the job runner).
create or replace function public.apply_scheduled_prices() returns int
language plpgsql security definer set search_path = public as $$
declare
  r record;
  n int := 0;
begin
  for r in select * from public.product_price_history
           where status = 'scheduled' and effective_at <= now()
           order by effective_at for update skip locked loop
    update public.product_variants
       set price_minor = r.new_price_minor, compare_at_price_minor = r.new_compare_at_minor
     where id = r.variant_id;
    update public.product_price_history set status = 'applied' where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;

create table public.collections (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text,
  image_url text,
  accent_color text,
  is_active boolean not null default false,
  position int not null default 0,
  seo jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger collections_updated before update on public.collections for each row execute function public.set_updated_at();

create table public.collection_products (
  collection_id uuid not null references public.collections(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  position int not null default 0,
  primary key (collection_id, product_id)
);

create table public.redirects (
  id uuid primary key default gen_random_uuid(),
  from_path text not null unique check (from_path ~ '^/'),
  to_path text not null check (to_path ~ '^/'),
  status_code int not null default 308 check (status_code in (301, 302, 307, 308)),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- CMS: pages composed of structured blocks. Drafts live in content_blocks;
-- publishing snapshots the blocks into content_versions (immutable).
-- ---------------------------------------------------------------------------
create table public.content_pages (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*(/[a-z0-9]+(-[a-z0-9]+)*)*$'),
  title text not null,
  kind text not null default 'page' check (kind in ('home', 'page', 'policy', 'blog')),
  excerpt text,
  cover_image_url text,
  seo jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  published_version int,
  published_at timestamptz,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger content_pages_updated before update on public.content_pages for each row execute function public.set_updated_at();

create table public.content_blocks (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.content_pages(id) on delete cascade,
  position int not null default 0,
  type text not null check (type in ('hero', 'image_text', 'product_collection', 'category_grid', 'promo_banner',
                                      'video', 'faq', 'newsletter', 'testimonials', 'rich_text', 'brand_story',
                                      'cta', 'flavour_discovery', 'bundle_builder', 'subscription', 'freshness', 'social')),
  is_visible boolean not null default true,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create index content_blocks_page_idx on public.content_blocks(page_id, position);

create table public.content_versions (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.content_pages(id) on delete cascade,
  version int not null,
  title text not null,
  blocks jsonb not null,
  seo jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (page_id, version)
);
create trigger content_versions_immutable before update on public.content_versions
  for each row execute function public.prevent_mutation();

create or replace function public.publish_content_page(p_page_id uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_version int;
  v_page public.content_pages;
begin
  perform public.require_permission('content.write');
  select * into v_page from public.content_pages where id = p_page_id for update;
  if not found then raise exception 'NOT_FOUND: page'; end if;
  select coalesce(max(version), 0) + 1 into v_version from public.content_versions where page_id = p_page_id;
  insert into public.content_versions (page_id, version, title, blocks, seo, created_by)
  select p_page_id, v_version, v_page.title,
         coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'type', b.type, 'data', b.data) order by b.position)
                  filter (where b.is_visible), '[]'::jsonb),
         v_page.seo, auth.uid()
    from public.content_blocks b where b.page_id = p_page_id;
  update public.content_pages
     set status = 'published', published_version = v_version, published_at = now(), updated_by = auth.uid()
   where id = p_page_id;
  perform public.write_audit('publish', 'content_pages', p_page_id::text, null, jsonb_build_object('version', v_version));
  return v_version;
end $$;

-- Published view of a page (public).
create or replace view public.published_pages with (security_invoker = false) as
  select p.id, p.slug, p.title, p.kind, p.excerpt, p.cover_image_url, p.published_at,
         v.blocks, coalesce(v.seo, p.seo) as seo, v.version
    from public.content_pages p
    join public.content_versions v on v.page_id = p.id and v.version = p.published_version
   where p.status = 'published';

create trigger audit_products after insert or update or delete on public.products for each row execute function public.audit_row();
create trigger audit_product_variants after insert or update or delete on public.product_variants for each row execute function public.audit_row();
create trigger audit_categories after insert or update or delete on public.categories for each row execute function public.audit_row();
create trigger audit_collections after insert or update or delete on public.collections for each row execute function public.audit_row();
create trigger audit_content_pages after insert or update or delete on public.content_pages for each row execute function public.audit_row();
