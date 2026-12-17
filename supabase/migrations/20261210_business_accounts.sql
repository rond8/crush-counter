-- Business accounts
-- Users can turn their account into a business page (cafe, sari-sari store,
-- mall, and so on), publish updates, and collect hearts from the community.

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references public.profiles(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 80),
  category text not null check (
    category in (
      'cafe',
      'sari-sari store',
      'mall',
      'restaurant',
      'bakery',
      'barbershop',
      'salon',
      'grocery',
      'online shop',
      'service',
      'other'
    )
  ),
  description text check (description is null or char_length(description) <= 600),
  address text check (address is null or char_length(address) <= 200),
  contact text check (contact is null or char_length(contact) <= 80),
  image_url text check (image_url is null or image_url ~ '^https://'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists businesses_category_idx on public.businesses (category);
create index if not exists businesses_created_at_idx on public.businesses (created_at desc);

create table if not exists public.business_posts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text check (title is null or char_length(title) <= 120),
  body text not null check (char_length(trim(body)) between 1 and 1000),
  image_url text check (image_url is null or image_url ~ '^https://'),
  created_at timestamptz not null default now()
);

create index if not exists business_posts_business_idx
  on public.business_posts (business_id, created_at desc);

create table if not exists public.business_hearts (
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (business_id, user_id)
);

create index if not exists business_hearts_user_idx
  on public.business_hearts (user_id);

create table if not exists public.business_post_hearts (
  post_id uuid not null references public.business_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create index if not exists business_post_hearts_user_idx
  on public.business_post_hearts (user_id);

-- Keep updated_at fresh whenever a business edits its page.
create or replace function public.touch_business_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists businesses_touch_updated_at on public.businesses;
create trigger businesses_touch_updated_at
  before update on public.businesses
  for each row execute function public.touch_business_updated_at();

alter table public.businesses enable row level security;
alter table public.business_posts enable row level security;
alter table public.business_hearts enable row level security;
alter table public.business_post_hearts enable row level security;

-- Businesses: everyone can browse, only the owner can create/edit/remove.
drop policy if exists "Businesses are readable by everyone" on public.businesses;
create policy "Businesses are readable by everyone"
  on public.businesses for select
  using (true);

drop policy if exists "Users can create their own business" on public.businesses;
create policy "Users can create their own business"
  on public.businesses for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists "Owners can update their business" on public.businesses;
create policy "Owners can update their business"
  on public.businesses for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists "Owners can delete their business" on public.businesses;
create policy "Owners can delete their business"
  on public.businesses for delete to authenticated
  using (owner_id = auth.uid());

-- Business posts: anyone can read, only the business owner can publish.
drop policy if exists "Business posts are readable by everyone" on public.business_posts;
create policy "Business posts are readable by everyone"
  on public.business_posts for select
  using (true);

drop policy if exists "Owners can publish business posts" on public.business_posts;
create policy "Owners can publish business posts"
  on public.business_posts for insert to authenticated
  with check (
    author_id = auth.uid()
    and exists (
      select 1 from public.businesses b
      where b.id = business_id and b.owner_id = auth.uid()
    )
  );

drop policy if exists "Owners can update business posts" on public.business_posts;
create policy "Owners can update business posts"
  on public.business_posts for update to authenticated
  using (
    exists (
      select 1 from public.businesses b
      where b.id = business_id and b.owner_id = auth.uid()
    )
  )
  with check (
    author_id = auth.uid()
    and exists (
      select 1 from public.businesses b
      where b.id = business_id and b.owner_id = auth.uid()
    )
  );

drop policy if exists "Owners can delete business posts" on public.business_posts;
create policy "Owners can delete business posts"
  on public.business_posts for delete to authenticated
  using (
    exists (
      select 1 from public.businesses b
      where b.id = business_id and b.owner_id = auth.uid()
    )
  );

-- Hearts on a business page.
drop policy if exists "Business hearts are readable by everyone" on public.business_hearts;
create policy "Business hearts are readable by everyone"
  on public.business_hearts for select
  using (true);

drop policy if exists "Users can heart a business" on public.business_hearts;
create policy "Users can heart a business"
  on public.business_hearts for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Users can remove their business heart" on public.business_hearts;
create policy "Users can remove their business heart"
  on public.business_hearts for delete to authenticated
  using (user_id = auth.uid());

-- Hearts on a business update/post.
drop policy if exists "Business post hearts are readable by everyone" on public.business_post_hearts;
create policy "Business post hearts are readable by everyone"
  on public.business_post_hearts for select
  using (true);

drop policy if exists "Users can heart a business post" on public.business_post_hearts;
create policy "Users can heart a business post"
  on public.business_post_hearts for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Users can remove their business post heart" on public.business_post_hearts;
create policy "Users can remove their business post heart"
  on public.business_post_hearts for delete to authenticated
  using (user_id = auth.uid());

grant select on public.businesses to anon, authenticated;
grant insert, update, delete on public.businesses to authenticated;

grant select on public.business_posts to anon, authenticated;
grant insert, update, delete on public.business_posts to authenticated;

grant select on public.business_hearts to anon, authenticated;
grant insert, delete on public.business_hearts to authenticated;

grant select on public.business_post_hearts to anon, authenticated;
grant insert, delete on public.business_post_hearts to authenticated;

comment on table public.businesses is 'Business pages owned by a user account (cafe, sari-sari store, mall, etc.).';
comment on table public.business_posts is 'Updates published by a business owner on their business page.';
comment on table public.business_hearts is 'Hearts/ratings given by users to a business page.';
comment on table public.business_post_hearts is 'Hearts given by users to a business update.';
