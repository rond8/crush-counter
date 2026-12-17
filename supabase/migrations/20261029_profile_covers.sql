-- Profile covers
-- Users can either upload a public cover photo or use their Living Flag
-- as the banner at the top of their profile.

alter table profiles add column if not exists cover_url text;
alter table profiles add column if not exists cover_type text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_cover_type_check'
  ) then
    alter table profiles
      add constraint profiles_cover_type_check
      check (cover_type is null or cover_type in ('photo', 'flag'));
  end if;
end $$;

comment on column profiles.cover_url is 'Public URL of the uploaded profile cover photo.';
comment on column profiles.cover_type is 'Cover mode: photo, flag, or null for the default gradient.';
