-- WYC Capital investor portal: database, file storage and access rules.
-- Paste the whole file into Supabase → SQL Editor → New query → Run. Safe to run again.
--
-- Who can see what (Row Level Security):
--   * An investor reads only their own profile, their own document rows and their own files.
--   * The admin (role = 'admin') reads and writes everything.
--   * Visitors who are not signed in read nothing.
-- Nothing private is in this file. Investor data lives only in the Supabase project.

-- ───────────────────────── Tables ─────────────────────────

create table if not exists public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  full_name  text not null default '',
  email      text not null default '',
  role       text not null default 'investor' check (role in ('admin', 'investor')),
  created_at timestamptz not null default now()
);

create table if not exists public.documents (
  id           uuid primary key default gen_random_uuid(),
  investor_id  uuid not null references public.profiles (id) on delete cascade,
  title        text not null check (length(title) between 1 and 200),
  period       text not null default '' check (length(period) <= 60),
  storage_path text not null unique,
  created_at   timestamptz not null default now()
);

create index if not exists documents_investor_id_idx on public.documents (investor_id);

-- For a project set up with an earlier copy of this file.
alter table public.profiles add column if not exists email text not null default '';

-- ───────────────────────── Admin check ─────────────────────────
-- Runs with the owner's rights so the rules below can ask "is this person the admin?"
-- without the profiles rule checking itself in a loop.

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin'
  );
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- ───────────────────────── Row Level Security ─────────────────────────

alter table public.profiles  enable row level security;
alter table public.documents enable row level security;

-- Signed-out visitors get no access at all, even before the rules are read.
revoke all on public.profiles, public.documents from anon;
grant select, insert, update, delete on public.profiles, public.documents to authenticated;

drop policy if exists "profiles: read own or admin" on public.profiles;
create policy "profiles: read own or admin" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "profiles: admin writes" on public.profiles;
create policy "profiles: admin writes" on public.profiles
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists "documents: read own or admin" on public.documents;
create policy "documents: read own or admin" on public.documents
  for select to authenticated
  using (investor_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "documents: admin writes" on public.documents;
create policy "documents: admin writes" on public.documents
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- ───────────────────────── File storage ─────────────────────────
-- One private bucket. Files are stored as  <investor id>/<random>-<file name>.
-- Private means no public links: every download needs a signed link that expires.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'statements', 'statements', false, 20971520,  -- 20 MB per file
  array['application/pdf',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'text/csv']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- An investor can open a file only if it sits in their own folder AND the admin
-- has listed it as one of their documents.
drop policy if exists "statements: investor reads own" on storage.objects;
create policy "statements: investor reads own" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'statements'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.documents d
      where d.storage_path = storage.objects.name
        and d.investor_id = (select auth.uid())
    )
  );

drop policy if exists "statements: admin reads" on storage.objects;
create policy "statements: admin reads" on storage.objects
  for select to authenticated
  using (bucket_id = 'statements' and (select public.is_admin()));

drop policy if exists "statements: admin uploads" on storage.objects;
create policy "statements: admin uploads" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'statements' and (select public.is_admin()));

drop policy if exists "statements: admin updates" on storage.objects;
create policy "statements: admin updates" on storage.objects
  for update to authenticated
  using (bucket_id = 'statements' and (select public.is_admin()))
  with check (bucket_id = 'statements' and (select public.is_admin()));

drop policy if exists "statements: admin deletes" on storage.objects;
create policy "statements: admin deletes" on storage.objects
  for delete to authenticated
  using (bucket_id = 'statements' and (select public.is_admin()));
