-- DEVELOPMENT-ONLY seed data. Applied by `supabase db reset` locally. NEVER run against production.
-- Prices are illustrative development prices, not actual business prices. All products are flagged is_demo.

update public.site_settings set value = jsonb_set(value, '{require_admin_mfa}', 'false') where key = 'security';
update public.site_settings set value = jsonb_build_object('enabled', true, 'messages', jsonb_build_array(
  'Freshly cultured in small batches', 'Lagos delivery — development preview')) where key = 'announcement';
update public.site_settings set value = value || jsonb_build_object('email', 'hello@cultured.test', 'phone', '+2348000000000',
  'whatsapp', '+2348000000000', 'address', 'Lagos, Nigeria', 'hours', 'Mon–Sat, 8am–6pm') where key = 'contact';
update public.site_settings set value = value || jsonb_build_object('subscriptions_enabled', true, 'corporate_enabled', true) where key = 'commerce';
update public.site_settings set value = value || jsonb_build_object('bank_name', 'Demo Bank (development)', 'account_name', 'Cultured Foods Ltd (demo)',
  'account_number', '0000000000') where key = 'bank_transfer';
update public.site_settings set value = value || jsonb_build_object('display', true, 'min_order_minor', 1500000) where key = 'araf';
update public.site_settings set value = value || jsonb_build_object('admin_email', 'ops@cultured.test') where key = 'notifications';

update public.payment_providers set is_enabled = true where id in ('paystack', 'bank_transfer', 'araf', 'flutterwave');

-- Catalogue ----------------------------------------------------------------------------------------------
insert into public.categories (id, name, slug, description, image_url, accent_color, position, is_active) values
  ('10000000-0000-4000-8000-000000000001', 'Yoghurt', 'yoghurt', 'Creamy, cultured everyday favourites.', '/placeholders/category-yoghurt.svg', '#C65678', 1, true),
  ('10000000-0000-4000-8000-000000000002', 'Greek Yoghurt', 'greek-yoghurt', 'Thick, strained and wonderfully rich.', '/placeholders/category-greek.svg', '#547A59', 2, true),
  ('10000000-0000-4000-8000-000000000003', 'Bundles & Boxes', 'bundles', 'Mix, match and share.', '/placeholders/category-bundles.svg', '#43283D', 3, true);

insert into public.product_attributes (id, name, slug, input_type, is_variant_axis, unit, position) values
  ('20000000-0000-4000-8000-000000000001', 'Size', 'size', 'select', true, 'ml', 1),
  ('20000000-0000-4000-8000-000000000002', 'Flavour', 'flavour', 'select', false, null, 2),
  ('20000000-0000-4000-8000-000000000003', 'Dietary', 'dietary', 'multiselect', false, null, 3);

insert into public.attribute_values (id, attribute_id, value, slug, swatch_color, position) values
  ('21000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '250ml', '250ml', null, 1),
  ('21000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', '500ml', '500ml', null, 2),
  ('21000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000001', '1 litre', '1-litre', null, 3),
  ('22000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', 'Vanilla', 'vanilla', '#F3E3C3', 1),
  ('22000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'Strawberry', 'strawberry', '#E58BA0', 2),
  ('22000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000002', 'Blueberry', 'blueberry', '#6F6AA8', 3),
  ('22000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000002', 'Natural', 'natural', '#F4EFE6', 4),
  ('22000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000002', 'Mango', 'mango', '#F2B84B', 5),
  ('22000000-0000-4000-8000-000000000006', '20000000-0000-4000-8000-000000000002', 'Coconut', 'coconut', '#EDE6DA', 6),
  ('23000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000003', 'Vegetarian', 'vegetarian', null, 1);

-- product rows: (n, slug, name, short, flavour slug, category, accent)
with p(n, slug, name, short_desc, flavour, cat) as (values
  (1, 'classic-vanilla-yoghurt', 'Classic Vanilla Yoghurt', 'Smooth, mellow and endlessly spoonable.', 'vanilla', '10000000-0000-4000-8000-000000000001'),
  (2, 'strawberry-swirl-yoghurt', 'Strawberry Swirl Yoghurt', 'Ribbons of strawberry through creamy yoghurt.', 'strawberry', '10000000-0000-4000-8000-000000000001'),
  (3, 'blueberry-bliss-yoghurt', 'Blueberry Bliss Yoghurt', 'Deep blueberry flavour, gently tangy.', 'blueberry', '10000000-0000-4000-8000-000000000001'),
  (4, 'natural-greek-yoghurt', 'Natural Greek Yoghurt', 'Thick, strained and unsweetened.', 'natural', '10000000-0000-4000-8000-000000000002'),
  (5, 'mango-passion-yoghurt', 'Mango Passion Yoghurt', 'Sunny mango with a bright, tropical lift.', 'mango', '10000000-0000-4000-8000-000000000001'),
  (6, 'coconut-dream-yoghurt', 'Coconut Dream Yoghurt', 'Silky coconut, softly sweet.', 'coconut', '10000000-0000-4000-8000-000000000001')
)
insert into public.products (id, slug, name, short_description, description, category_id, status, is_featured, featured_position,
                             ingredients, allergens, storage_instructions, shelf_life, requires_cold_chain, is_demo, tags,
                             subscription_eligible, content_sections)
select ('30000000-0000-4000-8000-00000000000' || n)::uuid, slug, name, short_desc,
       'DEMO PRODUCT — replace with the business''s real product description in Admin → Products.',
       cat::uuid, 'active', n <= 4, n,
       'To be supplied by the business.', 'Contains milk (demo — verify before launch).',
       'Keep refrigerated at 0–5°C. Once opened, consume within 3 days.', 'Best before date printed on pack.',
       true, true, array[flavour, 'yoghurt'], true,
       jsonb_build_array(jsonb_build_object('title', 'Serving ideas', 'body', 'Lovely with granola, fresh fruit or a drizzle of honey.'))
  from p;

insert into public.product_attribute_values (product_id, attribute_value_id)
select ('30000000-0000-4000-8000-00000000000' || n)::uuid, v::uuid from (values
  (1, '22000000-0000-4000-8000-000000000001'), (2, '22000000-0000-4000-8000-000000000002'), (3, '22000000-0000-4000-8000-000000000003'),
  (4, '22000000-0000-4000-8000-000000000004'), (5, '22000000-0000-4000-8000-000000000005'), (6, '22000000-0000-4000-8000-000000000006')) t(n, v);

-- variants: 250ml ₦1,500 / 500ml ₦2,800 / 1 litre ₦5,000 (illustrative)
insert into public.product_variants (id, product_id, sku, name, price_minor, cost_minor, volume_ml, position)
select ('31000000-0000-4000-8000-0000000000' || n || s)::uuid, ('30000000-0000-4000-8000-00000000000' || n)::uuid,
       'CUL-' || n || '-' || sz, sz_name, price, cost, vol, s
  from generate_series(1, 6) n,
       (values (1, '250', '250ml', 150000, 70000, 250), (2, '500', '500ml', 280000, 130000, 500), (3, '1000', '1 litre', 500000, 240000, 1000)) v(s, sz, sz_name, price, cost, vol);

insert into public.variant_attribute_values (variant_id, attribute_value_id)
select ('31000000-0000-4000-8000-0000000000' || n || s)::uuid, ('21000000-0000-4000-8000-00000000000' || s)::uuid
  from generate_series(1, 6) n, generate_series(1, 3) s;

insert into public.product_images (product_id, url, alt, position, is_featured, is_placeholder)
select ('30000000-0000-4000-8000-00000000000' || n)::uuid, '/placeholders/jar-' || f || '.svg',
       'Illustrative placeholder of a ' || f || ' yoghurt jar (not a product photograph)', 0, true, true
  from (values (1, 'vanilla'), (2, 'strawberry'), (3, 'blueberry'), (4, 'natural'), (5, 'mango'), (6, 'coconut')) t(n, f);

-- Bundles
insert into public.products (id, slug, name, short_description, description, category_id, status, product_type, bundle_config,
                             is_featured, featured_position, requires_cold_chain, is_demo, storage_instructions, araf_eligible)
values
  ('30000000-0000-4000-8000-000000000007', 'mixed-flavour-discovery-box', 'Mixed Flavour Discovery Box',
   'Choose any three 250ml flavours.', 'DEMO BUNDLE — pick three favourites.', '10000000-0000-4000-8000-000000000003', 'active', 'bundle',
   jsonb_build_object('mode', 'pick', 'pick_count', 3, 'eligible_variant_ids', jsonb_build_array(
     '31000000-0000-4000-8000-000000000011', '31000000-0000-4000-8000-000000000021', '31000000-0000-4000-8000-000000000031',
     '31000000-0000-4000-8000-000000000041', '31000000-0000-4000-8000-000000000051', '31000000-0000-4000-8000-000000000061')),
   true, 5, true, true, 'Keep refrigerated at 0–5°C.', false),
  ('30000000-0000-4000-8000-000000000008', 'family-breakfast-bundle', 'Family Breakfast Bundle',
   'Two litres of yoghurt plus four 250ml favourites.', 'DEMO BUNDLE — fixed composition.', '10000000-0000-4000-8000-000000000003', 'active', 'bundle',
   jsonb_build_object('mode', 'fixed'), true, 6, true, true, 'Keep refrigerated at 0–5°C.', true);

insert into public.product_variants (id, product_id, sku, name, price_minor, compare_at_price_minor, track_inventory, position) values
  ('31000000-0000-4000-8000-000000000071', '30000000-0000-4000-8000-000000000007', 'CUL-BOX-3', 'Box of 3 × 250ml', 420000, 450000, false, 1),
  ('31000000-0000-4000-8000-000000000081', '30000000-0000-4000-8000-000000000008', 'CUL-FAM-1', 'Family bundle', 1500000, null, false, 1);

insert into public.bundle_components (bundle_product_id, variant_id, quantity) values
  ('30000000-0000-4000-8000-000000000008', '31000000-0000-4000-8000-000000000013', 1),
  ('30000000-0000-4000-8000-000000000008', '31000000-0000-4000-8000-000000000043', 1),
  ('30000000-0000-4000-8000-000000000008', '31000000-0000-4000-8000-000000000021', 2),
  ('30000000-0000-4000-8000-000000000008', '31000000-0000-4000-8000-000000000031', 2);

insert into public.product_images (product_id, url, alt, position, is_featured, is_placeholder) values
  ('30000000-0000-4000-8000-000000000007', '/placeholders/bundle-discovery.svg', 'Illustrative placeholder of three yoghurt jars (not a product photograph)', 0, true, true),
  ('30000000-0000-4000-8000-000000000008', '/placeholders/bundle-family.svg', 'Illustrative placeholder of a breakfast bundle (not a product photograph)', 0, true, true);

insert into public.collections (id, name, slug, description, is_active, position) values
  ('40000000-0000-4000-8000-000000000001', 'Fruit Favourites', 'fruit-favourites', 'Our brightest, fruitiest flavours.', true, 1);
insert into public.collection_products (collection_id, product_id, position) values
  ('40000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002', 1),
  ('40000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000003', 2),
  ('40000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000005', 3);

-- Inventory ----------------------------------------------------------------------------------------------
insert into public.inventory_locations (id, name, code, address, state, city, is_pickup_point, has_cold_storage, pickup_instructions) values
  ('50000000-0000-4000-8000-000000000001', 'Lekki Kitchen (demo)', 'LEK', 'Demo address, Lekki', 'Lagos', 'Lekki', true, true,
   'Collect from the front desk, Mon–Sat 9am–5pm.');

insert into public.inventory_batches (variant_id, location_id, batch_number, manufactured_on, received_on, expires_on,
                                      qty_received, qty_available, unit_cost_minor, supplier)
select v.id, '50000000-0000-4000-8000-000000000001', 'DEV-' || v.sku, current_date - 1, current_date - 1, current_date + 14,
       40, 40, v.cost_minor, 'In-house'
  from public.product_variants v where v.track_inventory;

-- Delivery ------------------------------------------------------------------------------------------------
insert into public.delivery_zones (id, name, state, cities, fee_minor, free_delivery_threshold_minor, min_order_minor, lead_days,
                                   same_day_available, same_day_cutoff, is_active, position) values
  ('60000000-0000-4000-8000-000000000001', 'Lagos Island & Lekki', 'Lagos', array['Lekki', 'Victoria Island', 'Ikoyi', 'Ajah'], 150000, 2000000, 300000, 1, false, null, true, 1),
  ('60000000-0000-4000-8000-000000000002', 'Lagos Mainland', 'Lagos', array['Ikeja', 'Yaba', 'Surulere', 'Maryland'], 200000, 2500000, 300000, 1, false, null, true, 2);

insert into public.delivery_slots (zone_id, label, start_time, end_time, days_of_week, capacity, cutoff_minutes, position) values
  (null, 'Morning (9am – 12pm)', '09:00', '12:00', '{1,2,3,4,5,6}', 30, 720, 1),
  (null, 'Afternoon (1pm – 5pm)', '13:00', '17:00', '{1,2,3,4,5,6}', 30, 240, 2);

insert into public.coupons (code, description, discount_type, value, min_subtotal_minor, max_discount_minor, per_customer_limit, first_order_only) values
  ('WELCOME10', '10% off your first order (demo)', 'percentage', 1000, 300000, 500000, 1, true),
  ('FREESHIP', 'Free delivery (demo)', 'free_delivery', 0, 500000, null, null, false);

-- CMS -----------------------------------------------------------------------------------------------------
insert into public.content_pages (id, slug, title, kind, seo) values
  ('70000000-0000-4000-8000-000000000001', 'home', 'Home', 'home', '{}'),
  ('70000000-0000-4000-8000-000000000002', 'about', 'Our Story', 'page', '{}'),
  ('70000000-0000-4000-8000-000000000003', 'faq', 'Frequently asked questions', 'page', '{}'),
  ('70000000-0000-4000-8000-000000000004', 'privacy', 'Privacy policy', 'policy', '{}'),
  ('70000000-0000-4000-8000-000000000005', 'terms', 'Terms and conditions', 'policy', '{}'),
  ('70000000-0000-4000-8000-000000000006', 'delivery-policy', 'Delivery policy', 'policy', '{}'),
  ('70000000-0000-4000-8000-000000000007', 'refund-policy', 'Refund policy', 'policy', '{}');

insert into public.content_blocks (page_id, position, type, data) values
  ('70000000-0000-4000-8000-000000000001', 1, 'hero', jsonb_build_object(
     'eyebrow', 'The everyday, made lovely', 'headline', 'A little joy in every', 'headline_accent', 'spoonful',
     'body', 'Discover delicious everyday favourites, thoughtfully made and conveniently delivered.',
     'primary_cta', jsonb_build_object('label', 'Shop now', 'href', '/shop'),
     'secondary_cta', jsonb_build_object('label', 'Explore our flavours', 'href', '/#flavours'),
     'image_url', '/placeholders/hero-parfait.svg', 'image_alt', 'Illustrated yoghurt parfait with strawberries (placeholder artwork)',
     'image_caption', 'A spoonful worth slowing down for', 'show_price_from', true)),
  ('70000000-0000-4000-8000-000000000001', 2, 'category_grid', jsonb_build_object('title', 'Shop by category', 'eyebrow', 'Find your favourite')),
  ('70000000-0000-4000-8000-000000000001', 3, 'product_collection', jsonb_build_object('title', 'Bestsellers', 'eyebrow', 'Loved most', 'source', 'bestsellers', 'limit', 4)),
  ('70000000-0000-4000-8000-000000000001', 4, 'flavour_discovery', jsonb_build_object('title', 'Find your flavour', 'eyebrow', 'Flavour discovery',
     'body', 'From mellow vanilla to bright mango — every jar has its own mood.')),
  ('70000000-0000-4000-8000-000000000001', 5, 'bundle_builder', jsonb_build_object('title', 'Build your box', 'eyebrow', 'Mix & match',
     'body', 'Choose three favourites for a discovery box, or grab a family bundle for the week ahead.')),
  ('70000000-0000-4000-8000-000000000001', 6, 'brand_story', jsonb_build_object('eyebrow', 'Our story', 'title', 'Small batches. Big feelings.',
     'body', 'This is placeholder brand-story copy. Tell customers who you are, how you make your yoghurt and why it matters — edit it in Admin → Website.',
     'image_url', '/placeholders/story.svg', 'cta', jsonb_build_object('label', 'Read our story', 'href', '/about'))),
  ('70000000-0000-4000-8000-000000000001', 7, 'subscription', jsonb_build_object('title', 'Never run out', 'eyebrow', 'Subscriptions',
     'body', 'Set up a weekly or monthly delivery and pause, skip or cancel any time.', 'cta', jsonb_build_object('label', 'How subscriptions work', 'href', '/subscriptions'))),
  ('70000000-0000-4000-8000-000000000001', 8, 'freshness', jsonb_build_object('title', 'Fresh, from our kitchen to yours', 'items', jsonb_build_array(
     jsonb_build_object('title', 'Kept cold', 'body', 'Placeholder — describe your verified cold storage practice.'),
     jsonb_build_object('title', 'Delivered with care', 'body', 'Placeholder — describe your delivery handling.'),
     jsonb_build_object('title', 'Clearly dated', 'body', 'Placeholder — describe how customers can check freshness.')))),
  ('70000000-0000-4000-8000-000000000001', 9, 'newsletter', jsonb_build_object('title', 'Get the good news first', 'body', 'New flavours, seasonal boxes and the occasional treat. Unsubscribe any time.')),
  ('70000000-0000-4000-8000-000000000002', 1, 'rich_text', jsonb_build_object('body', E'## Our story\n\nPlaceholder copy. Replace with your real brand story in Admin → Website → Our Story.')),
  ('70000000-0000-4000-8000-000000000003', 1, 'faq', jsonb_build_object('items', jsonb_build_array(
     jsonb_build_object('q', 'Where do you deliver?', 'a', 'We deliver to the zones listed at checkout. Coverage is configured by our team and may change.'),
     jsonb_build_object('q', 'How should I store my yoghurt?', 'a', 'Keep refrigerated and follow the storage instructions on each product page.'),
     jsonb_build_object('q', 'When is my order confirmed?', 'a', 'Your order is confirmed once your payment has been verified.')))),
  ('70000000-0000-4000-8000-000000000004', 1, 'rich_text', jsonb_build_object('body', E'## Privacy policy\n\nDRAFT — must be reviewed by the business and its legal adviser for Nigeria Data Protection Act compliance before launch.')),
  ('70000000-0000-4000-8000-000000000005', 1, 'rich_text', jsonb_build_object('body', E'## Terms and conditions\n\nDRAFT — to be provided by the business.')),
  ('70000000-0000-4000-8000-000000000006', 1, 'rich_text', jsonb_build_object('body', E'## Delivery policy\n\nDRAFT — describe actual delivery coverage, timings and fees.')),
  ('70000000-0000-4000-8000-000000000007', 1, 'rich_text', jsonb_build_object('body', E'## Refund policy\n\nDRAFT — describe your refund rules for perishable goods.'));

do $$
declare p record;
begin
  for p in select id from public.content_pages loop
    perform public.publish_content_page(p.id);
  end loop;
end $$;
