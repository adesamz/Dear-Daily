-- Additional staff alert templates.
insert into public.notification_templates (key, channel, audience, subject, body) values
  ('admin_bank_receipt', 'email', 'admin', 'Bank transfer receipt uploaded — {{order_number}}',
   'A customer uploaded a transfer receipt for {{order_number}} (reference {{reference}}). Verify the funds in the bank account before confirming. Receipts never confirm payment automatically.')
on conflict do nothing;

-- ARAF eligibility of an existing order (used when a customer switches payment method to ARAF).
create or replace function public.araf_order_eligible(p_order_id uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_cfg jsonb := coalesce(public.setting('araf'), '{}'::jsonb);
  o public.orders;
begin
  select * into o from public.orders where id = p_order_id;
  if not found or not coalesce((v_cfg ->> 'display')::boolean, false) then return false; end if;
  if (v_cfg ->> 'min_order_minor') is not null and o.total_minor < (v_cfg ->> 'min_order_minor')::bigint then return false; end if;
  if (v_cfg ->> 'max_order_minor') is not null and o.total_minor > (v_cfg ->> 'max_order_minor')::bigint then return false; end if;
  return not exists (
    select 1 from public.order_items oi
      left join public.products p on p.id = oi.product_id
     where oi.order_id = o.id
       and not (coalesce(p.araf_eligible, false)
                or coalesce(v_cfg -> 'eligible_product_ids', '[]'::jsonb) ? oi.product_id::text
                or coalesce(v_cfg -> 'eligible_category_ids', '[]'::jsonb) ? coalesce(oi.category_id::text, '')));
end $$;
revoke execute on function public.araf_order_eligible(uuid) from public, anon, authenticated;
grant execute on function public.araf_order_eligible(uuid) to service_role;

alter table public.customer_addresses add column if not exists zone_id uuid references public.delivery_zones(id) on delete set null;

-- Record explicit marketing consent given at registration (unticked by default in the form).
create or replace function public.handle_signup_consent() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce((new.raw_user_meta_data ->> 'marketing_consent')::boolean, false) and new.email is not null then
    insert into public.marketing_consents (email, channel, status, source, consented_at, user_id)
    values (lower(new.email), 'email', 'subscribed', 'registration', now(), new.id)
    on conflict (email, channel) do update set status = 'subscribed', source = 'registration', consented_at = now(),
      withdrawn_at = null, user_id = excluded.user_id, updated_at = now();
  end if;
  return new;
end $$;
drop trigger if exists on_auth_user_consent on auth.users;
create trigger on_auth_user_consent after insert on auth.users for each row execute function public.handle_signup_consent();
