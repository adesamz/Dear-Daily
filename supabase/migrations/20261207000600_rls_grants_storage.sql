-- Cultured — Row Level Security, function grants and storage policies.
-- Principle: deny by default. Public can read published catalogue/content. Customers can read their own
-- records. Staff access is permission-based via has_permission(). Money-moving functions are service_role only.

do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;

-- Guards that RLS alone cannot express -------------------------------------------------------------
create or replace function public.is_trusted_caller() returns boolean
language sql stable as $$
  select coalesce(auth.role(), '') = 'service_role' or session_user not in ('authenticator', 'anon', 'authenticated')
$$;

create or replace function public.guard_product_changes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'active' and (tg_op = 'INSERT' or old.status <> 'active') then
    new.published_at := coalesce(new.published_at, now());
  end if;
  if public.is_trusted_caller() then return new; end if;
  if (tg_op = 'INSERT' and new.status <> 'draft') or (tg_op = 'UPDATE' and new.status is distinct from old.status) then
    if not public.has_permission('products.publish') then
      raise exception 'FORBIDDEN: products.publish required to change status' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger products_guard before insert or update on public.products for each row execute function public.guard_product_changes();

create or replace function public.guard_variant_price() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_trusted_caller() then return new; end if;
  if (new.price_minor is distinct from old.price_minor or new.compare_at_price_minor is distinct from old.compare_at_price_minor
      or new.cost_minor is distinct from old.cost_minor)
     and not public.has_permission('pricing.write') then
    raise exception 'FORBIDDEN: pricing.write required to change prices' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger product_variants_price_guard before update on public.product_variants for each row execute function public.guard_variant_price();

-- Catalogue: public reads published data -------------------------------------------------------------
create policy categories_read on public.categories for select using (is_active or public.has_permission('products.read'));
create policy categories_write on public.categories for all using (public.has_permission('categories.write')) with check (public.has_permission('categories.write'));

create policy brands_read on public.brands for select using (true);
create policy brands_write on public.brands for all using (public.has_permission('categories.write')) with check (public.has_permission('categories.write'));

create policy attributes_read on public.product_attributes for select using (true);
create policy attributes_write on public.product_attributes for all using (public.has_permission('categories.write')) with check (public.has_permission('categories.write'));
create policy attribute_values_read on public.attribute_values for select using (true);
create policy attribute_values_write on public.attribute_values for all using (public.has_permission('categories.write')) with check (public.has_permission('categories.write'));

create policy products_read on public.products for select using (status = 'active' or public.has_permission('products.read'));
create policy products_insert on public.products for insert with check (public.has_permission('products.write'));
create policy products_update on public.products for update using (public.has_permission('products.write')) with check (public.has_permission('products.write'));
create policy products_delete on public.products for delete using (public.has_permission('products.publish') and status = 'draft');

create policy pav_read on public.product_attribute_values for select using (true);
create policy pav_write on public.product_attribute_values for all using (public.has_permission('products.write')) with check (public.has_permission('products.write'));
create policy vav_read on public.variant_attribute_values for select using (true);
create policy vav_write on public.variant_attribute_values for all using (public.has_permission('products.write')) with check (public.has_permission('products.write'));

create policy variants_read on public.product_variants for select using (
  (is_active and exists (select 1 from public.products p where p.id = product_id and p.status = 'active'))
  or public.has_permission('products.read'));
create policy variants_write on public.product_variants for all using (public.has_permission('products.write')) with check (public.has_permission('products.write'));

create policy images_read on public.product_images for select using (
  exists (select 1 from public.products p where p.id = product_id and p.status = 'active') or public.has_permission('products.read'));
create policy images_write on public.product_images for all using (public.has_permission('products.write')) with check (public.has_permission('products.write'));

create policy bundle_components_read on public.bundle_components for select using (true);
create policy bundle_components_write on public.bundle_components for all using (public.has_permission('products.write')) with check (public.has_permission('products.write'));

create policy price_history_read on public.product_price_history for select using (public.has_permission('products.read'));
create policy price_history_schedule on public.product_price_history for insert with check (public.has_permission('pricing.write') and status = 'scheduled');
create policy price_history_cancel on public.product_price_history for update using (public.has_permission('pricing.write') and status = 'scheduled') with check (status in ('scheduled', 'cancelled'));

create policy collections_read on public.collections for select using (is_active or public.has_permission('products.read'));
create policy collections_write on public.collections for all using (public.has_permission('categories.write')) with check (public.has_permission('categories.write'));
create policy collection_products_read on public.collection_products for select using (true);
create policy collection_products_write on public.collection_products for all using (public.has_permission('categories.write')) with check (public.has_permission('categories.write'));

create policy redirects_read on public.redirects for select using (true);
create policy redirects_write on public.redirects for all using (public.has_permission('content.write')) with check (public.has_permission('content.write'));

create policy media_read on public.media_assets for select using (public.is_staff());
create policy media_write on public.media_assets for all using (public.has_permission('media.write')) with check (public.has_permission('media.write'));

-- CMS
create policy settings_read on public.site_settings for select using (is_public or public.has_permission('settings.write'));
create policy settings_write on public.site_settings for update using (
  public.has_permission('settings.write')
  or (key in ('announcement', 'seo', 'social', 'brand') and public.has_permission('content.write'))
  or (key = 'araf' and public.has_permission('araf.configure'))
  or (key = 'bank_transfer' and public.has_permission('payments.configure')))
  with check (true);

create policy pages_read on public.content_pages for select using (public.has_permission('content.write'));
create policy pages_write on public.content_pages for all using (public.has_permission('content.write')) with check (public.has_permission('content.write'));
create policy blocks_all on public.content_blocks for all using (public.has_permission('content.write')) with check (public.has_permission('content.write'));
create policy versions_read on public.content_versions for select using (public.has_permission('content.write'));

-- RBAC
create policy roles_read on public.roles for select using (auth.uid() is not null);
create policy permissions_read on public.permissions for select using (auth.uid() is not null);
create policy role_permissions_read on public.role_permissions for select using (auth.uid() is not null);
create policy role_permissions_write on public.role_permissions for all using (public.has_permission('users.manage')) with check (public.has_permission('users.manage'));
create policy user_roles_read on public.user_roles for select using (user_id = auth.uid() or public.has_permission('users.manage'));
-- Only a super admin can grant super_admin.
create policy user_roles_write on public.user_roles for insert with check (
  public.has_permission('users.manage') and (role_id <> 'super_admin' or exists (
    select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role_id = 'super_admin')));
create policy user_roles_delete on public.user_roles for delete using (
  public.has_permission('users.manage') and user_id <> auth.uid() and (role_id <> 'super_admin' or exists (
    select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role_id = 'super_admin')));

-- People
create policy profiles_own on public.profiles for select using (id = auth.uid() or public.has_permission('customers.read') or public.has_permission('users.manage'));
create policy profiles_update_own on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

create policy customers_read on public.customers for select using (user_id = auth.uid() or public.has_permission('customers.read'));
create policy customers_update_own on public.customers for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy addresses_own on public.customer_addresses for all
  using (exists (select 1 from public.customers c where c.id = customer_id and c.user_id = auth.uid()))
  with check (exists (select 1 from public.customers c where c.id = customer_id and c.user_id = auth.uid()));
create policy addresses_staff on public.customer_addresses for select using (public.has_permission('customers.read'));

-- Orders
create policy orders_read on public.orders for select using (user_id = auth.uid() or public.has_permission('orders.read'));
create policy order_items_read on public.order_items for select using (
  exists (select 1 from public.orders o where o.id = order_id and (o.user_id = auth.uid() or public.has_permission('orders.read'))));
create policy order_history_read on public.order_status_history for select using (
  exists (select 1 from public.orders o where o.id = order_id and (o.user_id = auth.uid() or public.has_permission('orders.read'))));
create policy order_notes_read on public.order_notes for select using (public.has_permission('orders.read'));
create policy order_notes_write on public.order_notes for insert with check (public.has_permission('orders.write') and author_id = auth.uid());

create policy reservations_read on public.stock_reservations for select using (public.has_permission('inventory.read'));

-- Inventory
create policy locations_read on public.inventory_locations for select using ((is_active and is_pickup_point) or public.has_permission('inventory.read'));
create policy locations_write on public.inventory_locations for all using (public.has_permission('inventory.write')) with check (public.has_permission('inventory.write'));
create policy batches_read on public.inventory_batches for select using (public.has_permission('inventory.read'));
-- Batch quantities change only through functions; metadata edits allowed.
create policy batches_update on public.inventory_batches for update using (public.has_permission('inventory.write')) with check (public.has_permission('inventory.write'));
create policy movements_read on public.inventory_movements for select using (public.has_permission('inventory.read'));

-- Quantities are changed only by inventory functions (which run as the table owner).
revoke update on public.inventory_batches from anon, authenticated;
grant update (supplier, storage_requirements, notes) on public.inventory_batches to authenticated;

-- Delivery
create policy zones_read on public.delivery_zones for select using (is_active or public.has_permission('delivery.manage'));
create policy zones_write on public.delivery_zones for all using (public.has_permission('delivery.manage')) with check (public.has_permission('delivery.manage'));
create policy slots_read on public.delivery_slots for select using (is_active or public.has_permission('delivery.manage'));
create policy slots_write on public.delivery_slots for all using (public.has_permission('delivery.manage')) with check (public.has_permission('delivery.manage'));
create policy deliveries_read on public.deliveries for select using (public.has_permission('delivery.manage') or public.has_permission('orders.read'));
create policy deliveries_write on public.deliveries for update using (public.has_permission('delivery.manage')) with check (public.has_permission('delivery.manage'));
create policy assignments_read on public.delivery_assignments for select using (courier_id = auth.uid() or public.has_permission('delivery.manage'));

-- Coupons & marketing
create policy coupons_all on public.coupons for all using (public.has_permission('marketing.manage')) with check (public.has_permission('marketing.manage'));
create policy redemptions_read on public.coupon_redemptions for select using (public.has_permission('marketing.manage') or public.has_permission('reports.view'));
create policy consents_read on public.marketing_consents for select using (user_id = auth.uid() or public.has_permission('marketing.manage'));

-- Payments
create policy providers_read on public.payment_providers for select using (is_enabled or public.has_permission('payments.read') or public.has_permission('payments.configure'));
create policy providers_write on public.payment_providers for update using (public.has_permission('payments.configure')) with check (public.has_permission('payments.configure'));
create policy payments_read on public.payments for select using (
  public.has_permission('payments.read')
  or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid()));
create policy attempts_read on public.payment_attempts for select using (public.has_permission('payments.read'));
create policy events_read on public.payment_events for select using (public.has_permission('payments.read'));
create policy recon_read on public.payment_reconciliations for select using (public.has_permission('payments.read'));
create policy recon_resolve on public.payment_reconciliations for update using (public.has_permission('payments.verify')) with check (public.has_permission('payments.verify'));
create policy araf_read on public.araf_checkout_sessions for select using (public.has_permission('araf.read') or public.has_permission('payments.read'));
create policy araf_events_read on public.araf_session_events for select using (public.has_permission('araf.read') or public.has_permission('payments.read'));
create policy refunds_read on public.refunds for select using (public.has_permission('payments.read') or public.has_permission('refunds.request'));

-- Growth
create policy subscriptions_read on public.subscriptions for select using (user_id = auth.uid() or public.has_permission('subscriptions.manage'));
create policy subscriptions_staff on public.subscriptions for update using (public.has_permission('subscriptions.manage')) with check (public.has_permission('subscriptions.manage'));
create policy subscription_items_read on public.subscription_items for select using (
  exists (select 1 from public.subscriptions s where s.id = subscription_id and (s.user_id = auth.uid() or public.has_permission('subscriptions.manage'))));
create policy subscription_events_read on public.subscription_events for select using (
  exists (select 1 from public.subscriptions s where s.id = subscription_id and (s.user_id = auth.uid() or public.has_permission('subscriptions.manage'))));

create policy corporate_read on public.corporate_accounts for select using (user_id = auth.uid() or public.has_permission('corporate.manage'));
create policy corporate_write on public.corporate_accounts for update using (public.has_permission('corporate.manage')) with check (public.has_permission('corporate.manage'));
create policy quotations_all on public.quotations for all using (public.has_permission('corporate.manage')) with check (public.has_permission('corporate.manage'));

create policy reviews_read on public.reviews for select using (status = 'approved' or user_id = auth.uid() or public.has_permission('products.write'));
create policy reviews_moderate on public.reviews for update using (public.has_permission('products.write')) with check (public.has_permission('products.write'));

create policy wishlists_own on public.wishlists for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy support_read on public.support_requests for select using (user_id = auth.uid() or public.has_permission('support.manage'));
create policy support_update on public.support_requests for update using (public.has_permission('support.manage')) with check (public.has_permission('support.manage'));

create policy templates_read on public.notification_templates for select using (public.is_staff());
create policy templates_write on public.notification_templates for update using (public.has_permission('settings.write')) with check (public.has_permission('settings.write'));
create policy notifications_own on public.notification_events for select using (
  (channel = 'in_app' and user_id = auth.uid()) or public.has_permission('settings.write'));

create policy jobs_read on public.background_jobs for select using (public.has_permission('settings.write') or public.has_permission('integrations.manage'));
create policy audit_read on public.audit_logs for select using (public.has_permission('audit.read'));
-- carts / cart_items: no policies => only the server (service_role) can access.

-- Views ----------------------------------------------------------------------------------------------
grant select on public.published_pages to anon, authenticated;

-- Function grants --------------------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

grant execute on function
  public.has_permission(text), public.is_staff(), public.my_permissions(), public.current_aal(), public.mfa_required(),
  public.is_trusted_caller(), public.slugify(text), public.lagos_today(), public.lagos_now_time(),
  public.variant_availability(uuid[]), public.track_order(text, text, text),
  public.fulfilment_transition_allowed(text, text), public.araf_transition_allowed(text, text)
to anon, authenticated;

grant execute on function
  public.submit_review(uuid, int, text, text), public.cancel_my_order(uuid), public.my_deliveries(boolean),
  public.courier_update_delivery(uuid, text, jsonb), public.subscription_action(uuid, text, date),
  public.publish_content_page(uuid), public.verify_bank_transfer(uuid, bigint, text, text),
  public.update_fulfilment_status(uuid, text, text), public.cancel_order(uuid, text),
  public.request_refund(uuid, bigint, text, text), public.approve_refund(uuid), public.reject_refund(uuid, text),
  public.complete_refund(uuid, boolean, text, text),
  public.receive_batch(uuid, uuid, text, int, date, date, bigint, text, text, text, text),
  public.adjust_batch(uuid, text, int, text), public.set_batch_quality(uuid, text, text),
  public.assign_delivery(uuid, uuid), public.admin_dashboard(timestamptz, timestamptz),
  public.report_sales(timestamptz, timestamptz, text, text), public.report_inventory(),
  public.require_permission(text)
to authenticated;

-- Everything (including money-moving functions) remains executable by service_role.
grant execute on all functions in schema public to service_role;

-- Storage ---------------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('media', 'media', true, 15728640, array['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif', 'video/mp4']),
  ('delivery-proofs', 'delivery-proofs', false, 8388608, array['image/jpeg', 'image/png', 'image/webp']),
  ('payment-receipts', 'payment-receipts', false, 8388608, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

create policy media_public_read on storage.objects for select using (bucket_id = 'media');
create policy media_staff_insert on storage.objects for insert with check (bucket_id = 'media' and public.has_permission('media.write'));
create policy media_staff_update on storage.objects for update using (bucket_id = 'media' and public.has_permission('media.write'));
create policy media_staff_delete on storage.objects for delete using (bucket_id = 'media' and public.has_permission('media.write'));

create policy proofs_courier_insert on storage.objects for insert with check (
  bucket_id = 'delivery-proofs' and public.has_permission('delivery.perform')
  and (storage.foldername(name))[1] = auth.uid()::text);
create policy proofs_read on storage.objects for select using (
  bucket_id = 'delivery-proofs' and (public.has_permission('delivery.manage') or (storage.foldername(name))[1] = auth.uid()::text));

create policy receipts_read on storage.objects for select using (bucket_id = 'payment-receipts' and public.has_permission('payments.verify'));
