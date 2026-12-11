-- Makes one existing Supabase user the portal admin. Run once, after schema.sql,
-- and after that person has accepted their invite and set a password.
-- In Supabase → SQL Editor: replace the email below with the admin's own email, then Run.
-- (Change it only in the SQL Editor. Never save a real email into this file in the repo.)

insert into public.profiles (id, full_name, email, role)
select u.id, 'Harrison Hu', lower(u.email), 'admin'
from auth.users u
where lower(u.email) = lower('ADMIN-EMAIL-HERE')
on conflict (id) do update set role = 'admin', full_name = excluded.full_name, email = excluded.email
returning id, full_name, email, role;
-- One row back = done. No rows back = that email has no account yet (invite it first).
