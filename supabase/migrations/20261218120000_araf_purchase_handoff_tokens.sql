-- Purchase handoff tokens (signed by DD) for ARAF verification/replay protection.
create table if not exists public.araf_purchase_handoff_tokens (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  transaction_id text not null,
  order_reference text not null,
  amount_kobo integer not null check (amount_kobo > 0),
  currency text not null default 'NGN',
  token_hash text not null unique,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists araf_purchase_handoff_tokens_order_idx on public.araf_purchase_handoff_tokens(order_id);
create index if not exists araf_purchase_handoff_tokens_tx_idx on public.araf_purchase_handoff_tokens(transaction_id);
alter table public.araf_purchase_handoff_tokens enable row level security;
