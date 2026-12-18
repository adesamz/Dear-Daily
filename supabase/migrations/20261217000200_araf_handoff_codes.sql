-- Short-lived, single-use handoff codes for Dear & Daily -> ARAF customer authentication.
-- Stores only a hash of the code; the raw code is returned once to the browser redirect.

create table if not exists public.dd_araf_handoff_codes (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id text not null,
  redirect_uri text not null,
  state_hash text not null,
  nonce_hash text not null,
  return_to text not null,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists dd_araf_handoff_codes_expires_at_idx on public.dd_araf_handoff_codes (expires_at);
create index if not exists dd_araf_handoff_codes_user_id_idx on public.dd_araf_handoff_codes (user_id);

alter table public.dd_araf_handoff_codes enable row level security;
-- No RLS policies: service-role only.