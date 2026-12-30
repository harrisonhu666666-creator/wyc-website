-- WYC Capital investor dashboard: tables and access rules. Run after schema.sql.
-- Paste the whole file into Supabase → SQL Editor → New query → Run. Safe to run again.
-- It only adds: nothing that exists today is changed or removed.
--
-- Who can see what (Row Level Security):
--   * An investor reads only their own money moves, account values and agreement terms.
--   * Fund and strategy wording is read by people with an account, once signed in.
--   * Only the admin writes.
--   * Visitors who are not signed in read nothing.
-- Nothing private is in this file. Names, numbers, terms and wording are typed in the admin page
-- and live only in the Supabase project.

-- ───────────────────────── Tables ─────────────────────────

-- The funds, with the words investors read about each one.
create table if not exists public.funds (
  id          text primary key check (id ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  name        text not null check (length(name) between 1 and 60),
  about       text not null default '',
  risk        text not null default '',
  better_when text not null default '',
  worse_when  text not null default '',
  sort        int  not null default 0,
  updated_at  timestamptz not null default now()
);

-- Other wording on the dashboard: 'strategy' (the Strategy tab) and 'note' (the monthly note).
create table if not exists public.portal_content (
  key        text primary key check (key in ('strategy', 'note')),
  value      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Money in and out. A deposit has its own unlock date.
create table if not exists public.money_moves (
  id          uuid primary key default gen_random_uuid(),
  investor_id uuid not null references public.profiles (id) on delete cascade,
  fund_id     text not null references public.funds (id) on delete restrict,
  kind        text not null check (kind in ('in', 'out')),
  amount      numeric(14,2) not null check (amount > 0),
  moved_on    date not null,
  unlock_on   date,
  created_at  timestamptz not null default now(),
  check (unlock_on is null or (kind = 'in' and unlock_on >= moved_on))
);
create index if not exists money_moves_investor_idx on public.money_moves (investor_id, moved_on);

-- Recorded account values: one per investor, fund and day (end of that day,
-- including any money that moved that day). They arrive automatically, one a day.
-- source says where a value came from: 'automatic', or 'correction' when the admin typed it.
create table if not exists public.account_values (
  id          uuid primary key default gen_random_uuid(),
  investor_id uuid not null references public.profiles (id) on delete cascade,
  fund_id     text not null references public.funds (id) on delete restrict,
  value_on    date not null,
  value       numeric(14,2) not null check (value >= 0),
  source      text not null default 'correction' check (source in ('automatic', 'correction')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (investor_id, fund_id, value_on)
);

-- One line per automatic update: when, from where, what was saved, what was held back.
create table if not exists public.value_imports (
  id      uuid primary key default gen_random_uuid(),
  ran_at  timestamptz not null default now(),
  source  text not null check (length(source) between 1 and 60),
  saved   int not null default 0,                -- values saved
  kept    int not null default 0,                -- days left alone because the admin had corrected them
  held    jsonb not null default '[]'::jsonb,    -- values not saved, each with the reason
  error   text not null default ''               -- why the whole update failed, if it did
);
create index if not exists value_imports_ran_idx on public.value_imports (ran_at desc);

-- Each investor's own signed terms. Kept per person because agreements can differ.
-- An empty box is simply not shown to the investor.
create table if not exists public.investor_terms (
  investor_id    uuid primary key references public.profiles (id) on delete cascade,
  signed_on      date,
  lock_months    int check (lock_months between 0 and 120),
  notice_count   int check (notice_count between 0 and 365),
  notice_unit    text not null default 'months' check (notice_unit in ('days', 'months')),
  paid_days      int check (paid_days between 0 and 90),        -- business days, after notice ends
  statement_days int check (statement_days between 0 and 60),   -- business days, after month end
  investor_share numeric(5,2) check (investor_share between 0 and 100),
  profit_note    text not null default '',
  payout_in      text not null default '',
  updated_at     timestamptz not null default now()
);

-- Statements and agreements are filtered apart on the Documents tab.
alter table public.documents add column if not exists kind text not null default 'statement';
alter table public.documents drop constraint if exists documents_kind_check;
alter table public.documents add constraint documents_kind_check check (kind in ('statement', 'agreement', 'other'));

-- ───────────────────────── Last-changed stamps ─────────────────────────

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$ begin new.updated_at := now(); return new; end $$;

do $$ declare t text; begin
  foreach t in array array['funds', 'portal_content', 'account_values', 'investor_terms'] loop
    execute format('drop trigger if exists touch_updated_at on public.%I', t);
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

-- ───────────────────────── Row Level Security ─────────────────────────

-- "Does this signed-in person have an account with us?"
create or replace function public.has_profile()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select exists (select 1 from public.profiles p where p.id = (select auth.uid())); $$;
revoke all on function public.has_profile() from public, anon;
grant execute on function public.has_profile() to authenticated;

alter table public.funds          enable row level security;
alter table public.portal_content enable row level security;
alter table public.money_moves    enable row level security;
alter table public.account_values enable row level security;
alter table public.investor_terms enable row level security;
alter table public.value_imports  enable row level security;

-- Signed-out visitors get no access at all, even before the rules are read.
revoke all on public.funds, public.portal_content, public.money_moves, public.account_values, public.investor_terms, public.value_imports from anon, authenticated;
grant select, insert, update, delete on public.funds, public.portal_content, public.money_moves, public.account_values, public.investor_terms, public.value_imports to authenticated;

-- An investor's own rows, or the admin.
drop policy if exists "money_moves: read own or admin" on public.money_moves;
create policy "money_moves: read own or admin" on public.money_moves
  for select to authenticated using (investor_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "account_values: read own or admin" on public.account_values;
create policy "account_values: read own or admin" on public.account_values
  for select to authenticated using (investor_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "investor_terms: read own or admin" on public.investor_terms;
create policy "investor_terms: read own or admin" on public.investor_terms
  for select to authenticated using (investor_id = (select auth.uid()) or (select public.is_admin()));

-- Wording: anyone with an account.
drop policy if exists "funds: read with an account" on public.funds;
create policy "funds: read with an account" on public.funds
  for select to authenticated using ((select public.has_profile()));

drop policy if exists "portal_content: read with an account" on public.portal_content;
create policy "portal_content: read with an account" on public.portal_content
  for select to authenticated using ((select public.has_profile()));

-- Only the admin writes, everywhere. (The update log is for the admin alone, so it has no read rule for investors.)
do $$ declare t text; begin
  foreach t in array array['funds', 'portal_content', 'money_moves', 'account_values', 'investor_terms', 'value_imports'] loop
    execute format('drop policy if exists %I on public.%I', t || ': admin writes', t);
    execute format('create policy %I on public.%I for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', t || ': admin writes', t);
  end loop;
end $$;

-- ───────────────────────── Automatic daily values ─────────────────────────

-- The one door for automatic values, whatever the source turns out to be. The source hands over
--   select import_account_values('name of the source',
--     '[{"investor_id": "…", "fund_id": "…", "value_on": "2026-01-31", "value": 1000.00}]');
-- or, when it could not get any: select import_account_values('name of the source', '[]', 'what went wrong');
-- It never guesses or fills a missing day, never overwrites a value the admin corrected, and holds back
-- anything that looks wrong for the admin to check. The access rules above still apply: only the admin
-- or the server itself can use it.
create or replace function public.import_account_values(p_source text, p_rows jsonb, p_error text default '')
returns public.value_imports
language plpgsql
set search_path = ''
as $$
declare
  r jsonb; run public.value_imports; why text; held jsonb := '[]'::jsonb; n_saved int := 0; n_kept int := 0;
  who uuid; fund text; day date; amount numeric; first_in date; last_on date; last_value numeric; moved numeric; expected numeric;
begin
  for r in select x from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) x order by x ->> 'value_on' loop
    why := null; expected := null;
    begin
      who := (r ->> 'investor_id')::uuid; fund := r ->> 'fund_id'; day := (r ->> 'value_on')::date; amount := round((r ->> 'value')::numeric, 2);
      select min(m.moved_on) into first_in from public.money_moves m where m.investor_id = who and m.fund_id = fund and m.kind = 'in';
      if who is null or fund is null or day is null or amount is null or amount < 0 or amount = 'NaN' then why := 'unreadable';
      elsif day > (now() at time zone 'utc')::date then why := 'future';
      elsif first_in is null or day < first_in then why := 'no_money';
      elsif exists (select 1 from public.account_values v where v.investor_id = who and v.fund_id = fund and v.value_on = day and v.source = 'correction') then
        n_kept := n_kept + 1; continue;
      else
        -- what the account should be near: the last value, plus or minus money moved since
        last_on := null; last_value := 0;
        select v.value_on, v.value into last_on, last_value from public.account_values v where v.investor_id = who and v.fund_id = fund and v.value_on < day order by v.value_on desc limit 1;
        select coalesce(sum(case when m.kind = 'in' then m.amount else -m.amount end), 0) into moved from public.money_moves m
          where m.investor_id = who and m.fund_id = fund and m.moved_on <= day and (last_on is null or m.moved_on > last_on);
        expected := greatest(0, coalesce(last_value, 0) + moved);
        if (expected = 0 and amount > 0) or (expected > 0 and abs(amount / expected - 1) > 0.10) then why := 'jump'; end if;
      end if;
      if why is null then
        insert into public.account_values (investor_id, fund_id, value_on, value, source) values (who, fund, day, amount, 'automatic')
          on conflict (investor_id, fund_id, value_on) do update set value = excluded.value where account_values.source = 'automatic';
        n_saved := n_saved + 1;
      end if;
    exception when insufficient_privilege then raise;
      when others then why := 'unreadable';
    end;
    if why is not null then held := held || jsonb_build_array(r || jsonb_build_object('why', why, 'expected', expected)); end if;
  end loop;
  insert into public.value_imports (source, saved, kept, held, error) values (p_source, n_saved, n_kept, held, coalesce(p_error, '')) returning * into run;
  return run;
end $$;
revoke all on function public.import_account_values(text, jsonb, text) from public, anon;
grant execute on function public.import_account_values(text, jsonb, text) to authenticated, service_role;
