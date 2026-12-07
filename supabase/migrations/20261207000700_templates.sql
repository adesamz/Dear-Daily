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
