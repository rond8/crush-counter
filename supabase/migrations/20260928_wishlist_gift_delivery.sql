alter table public.wishlists
  add column if not exists has_gift_delivery boolean not null default false;

create table if not exists public.wishlist_delivery_details (
  wishlist_id uuid primary key references public.wishlists(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  recipient_name text not null,
  recipient_phone text not null,
  delivery_address text not null,
  created_at timestamptz not null default now()
);

alter table public.wishlist_delivery_details enable row level security;

drop policy if exists "Wish owners can read gift delivery details" on public.wishlist_delivery_details;
create policy "Wish owners can read gift delivery details"
  on public.wishlist_delivery_details for select
  to authenticated
  using (owner_id = auth.uid());

drop policy if exists "Wish owners can save gift delivery details" on public.wishlist_delivery_details;
create policy "Wish owners can save gift delivery details"
  on public.wishlist_delivery_details for insert
  to authenticated
  with check (
    owner_id = auth.uid()
    and exists (
      select 1 from public.wishlists w
      where w.id = wishlist_id
        and w.poster_id = auth.uid()::text
        and w.type = 'shopee'
        and w.has_gift_delivery = true
    )
  );

drop policy if exists "Wish owners can update gift delivery details" on public.wishlist_delivery_details;
create policy "Wish owners can update gift delivery details"
  on public.wishlist_delivery_details for update
  to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists "Wish owners can delete gift delivery details" on public.wishlist_delivery_details;
create policy "Wish owners can delete gift delivery details"
  on public.wishlist_delivery_details for delete
  to authenticated
  using (owner_id = auth.uid());

revoke all on public.wishlist_delivery_details from anon, authenticated;
grant select, insert, update, delete on public.wishlist_delivery_details to authenticated;

create or replace function public.get_wishlist_delivery_details(p_wishlist_id uuid)
returns table(recipient_name text, recipient_phone text, delivery_address text)
language sql
stable
security definer
set search_path = ''
as $$
  select d.recipient_name, d.recipient_phone, d.delivery_address
  from public.wishlist_delivery_details d
  join public.wishlists w on w.id = d.wishlist_id
  where d.wishlist_id = p_wishlist_id
    and auth.uid() is not null
    and w.type = 'shopee'
    and w.status = 'active'
    and w.has_gift_delivery = true;
$$;

revoke all on function public.get_wishlist_delivery_details(uuid) from public, anon;
grant execute on function public.get_wishlist_delivery_details(uuid) to authenticated;
