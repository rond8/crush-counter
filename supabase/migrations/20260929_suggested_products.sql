create table if not exists public.suggested_products (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 120),
  description text check (description is null or char_length(description) <= 240),
  image_url text,
  affiliate_url text not null check (affiliate_url ~ '^https://'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint suggested_products_image_https check (image_url is null or image_url ~ '^https://')
);

create index if not exists suggested_products_created_at_idx
  on public.suggested_products (created_at desc);

alter table public.suggested_products enable row level security;

drop policy if exists "Suggested products are publicly readable" on public.suggested_products;
create policy "Suggested products are publicly readable"
  on public.suggested_products for select
  using (true);

drop policy if exists "Admins can add suggested products" on public.suggested_products;
create policy "Admins can add suggested products"
  on public.suggested_products for insert to authenticated
  with check (
    created_by = auth.uid()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin = true)
  );

drop policy if exists "Admins can remove suggested products" on public.suggested_products;
create policy "Admins can remove suggested products"
  on public.suggested_products for delete to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin = true));

grant select on public.suggested_products to anon, authenticated;
grant insert, delete on public.suggested_products to authenticated;
