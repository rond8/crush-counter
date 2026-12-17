grant delete on public.wishlists to authenticated;

drop policy if exists "Wish owners can delete wishlists" on public.wishlists;
create policy "Wish owners can delete wishlists"
  on public.wishlists for delete
  to authenticated
  using (poster_id = auth.uid()::text);
