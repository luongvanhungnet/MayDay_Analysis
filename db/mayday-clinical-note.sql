-- Optional clinician worksheet. Apply with the same database role that owns
-- the MayDay backend tables, or grant the backend database role explicitly.
-- Never expose this draft table directly through the Supabase Data API.
begin;
create table if not exists public.mayday_clinical_note (
  record_id bigint not null references public.hosobenhan(ma_ho_so) on delete cascade,
  encounter_key bigint not null check (encounter_key >= 0),
  fields jsonb not null check (jsonb_typeof(fields) = 'object'),
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  primary key (record_id, encounter_key)
);
alter table public.mayday_clinical_note enable row level security;
revoke all privileges on table public.mayday_clinical_note from public;
do $$
declare role_name text;
begin
 for role_name in select rolname from pg_roles where rolname in ('anon','authenticated','service_role')
 loop
  execute format('revoke all privileges on table public.mayday_clinical_note from %I', role_name);
 end loop;
end $$;
commit;
