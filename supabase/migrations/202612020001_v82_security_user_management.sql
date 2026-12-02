-- DGS App V82: secure profiles, role permissions, app permissions, inspections, tasks and audit log.
-- Run in Supabase SQL Editor. Review against the live V81 schema before applying to production.
create extension if not exists pgcrypto;

create table if not exists public.dgs_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null,
  role text not null default 'Operator' check (role in ('Super Admin','Admin','Commercial','Estimating','Plant','Manager','Supervisor','Engineer','Operator','office','Design Team','Client','Health & Safety')),
  status text not null default 'pending' check (status in ('pending','active','blocked','rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.dgs_role_permissions (
  role text not null check (role in ('Super Admin','Admin','Commercial','Estimating','Plant','Manager','Supervisor','Engineer','Operator','office','Design Team','Client','Health & Safety')),
  app_key text not null,
  allowed boolean not null default false,
  primary key(role, app_key)
);
create table if not exists public.dgs_user_permissions (
  user_id uuid not null references public.dgs_profiles(id) on delete cascade,
  app_key text not null,
  allowed boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key(user_id, app_key)
);
create table if not exists public.dgs_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id),
  actor_email text not null default '',
  target_user_id uuid references auth.users(id),
  target_email text not null default '',
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create table if not exists public.dgs_tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  due_date date,
  status text not null default 'Open',
  assigned_to uuid references auth.users(id),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create table if not exists public.dgs_inspections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  inspection_data jsonb not null,
  created_at timestamptz not null default now()
);

create or replace function public.dgs_is_admin() returns boolean
language sql stable security definer set search_path = public
as $$ select exists(select 1 from public.dgs_profiles p where p.id = auth.uid() and p.status = 'active' and p.role in ('Super Admin','Admin')); $$;
create or replace function public.dgs_is_super_admin() returns boolean
language sql stable security definer set search_path = public
as $$ select exists(select 1 from public.dgs_profiles p where p.id = auth.uid() and p.status = 'active' and p.role = 'Super Admin'); $$;
create or replace function public.dgs_has_app_access(p_app_key text) returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.dgs_profiles p
    where p.id = auth.uid() and p.status = 'active'
      and (p.role in ('Super Admin','Admin') and p_app_key = 'user_management'
        or coalesce((select up.allowed from public.dgs_user_permissions up where up.user_id=p.id and up.app_key=p_app_key),
                    (select rp.allowed from public.dgs_role_permissions rp where rp.role=p.role and rp.app_key=p_app_key), false))
  );
$$;

create or replace function public.dgs_handle_new_user() returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.dgs_profiles(id, full_name, email, role, status)
  values(new.id, coalesce(new.raw_user_meta_data->>'full_name',''), new.email, 'Operator', 'pending')
  on conflict(id) do update set email=excluded.email, full_name=excluded.full_name, updated_at=now();
  return new;
end;
$$;
drop trigger if exists on_auth_user_created_dgs on auth.users;
create trigger on_auth_user_created_dgs after insert on auth.users for each row execute procedure public.dgs_handle_new_user();

-- Default app list and role matrix. Individual user overrides take precedence.
insert into public.dgs_role_permissions(role,app_key,allowed)
select r.role, a.app_key, (a.app_key='dashboard' or
  (r.role='Plant' and a.app_key in ('plant_checks','plant_management','handbook')) or
  (r.role='Operator' and a.app_key in ('plant_checks','daily_diaries','handbook')) or
  (r.role='Engineer' and a.app_key in ('plant_checks','daily_diaries','site_inspections','permit_to_dig','handbook')) or
  (r.role='Supervisor' and a.app_key in ('plant_checks','plant_management','daily_diaries','site_inspections','risk_assessments','permit_to_dig','training','handbook')) or
  (r.role='Manager' and a.app_key in ('plant_checks','plant_management','mileage','daily_diaries','site_inspections','health_safety','risk_assessments','permit_to_dig','training','documents','handbook')) or
  (r.role='Commercial' and a.app_key in ('commercial','documents','handbook')) or
  (r.role='Estimating' and a.app_key in ('estimating','documents','handbook')) or
  (r.role='Design Team' and a.app_key in ('design','documents','handbook')) or
  (r.role='Health & Safety' and a.app_key in ('health_safety','risk_assessments','site_inspections','permit_to_dig','training','documents','handbook')) or
  (r.role='office' and a.app_key in ('mileage','daily_diaries','documents','training','handbook')) or
  (r.role='Client' and a.app_key in ('documents','handbook')) or
  (r.role='Admin' and a.app_key <> 'user_management') or r.role='Super Admin')
from (values ('Super Admin'),('Admin'),('Commercial'),('Estimating'),('Plant'),('Manager'),('Supervisor'),('Engineer'),('Operator'),('office'),('Design Team'),('Client'),('Health & Safety')) r(role)
cross join (values ('dashboard'),('plant_checks'),('plant_management'),('mileage'),('daily_diaries'),('site_inspections'),('health_safety'),('risk_assessments'),('permit_to_dig'),('commercial'),('estimating'),('design'),('documents'),('training'),('handbook'),('user_management')) a(app_key)
on conflict(role,app_key) do nothing;

alter table public.dgs_profiles enable row level security;
alter table public.dgs_role_permissions enable row level security;
alter table public.dgs_user_permissions enable row level security;
alter table public.dgs_audit_log enable row level security;
alter table public.dgs_tasks enable row level security;
alter table public.dgs_inspections enable row level security;

drop policy if exists "profile self or admins read" on public.dgs_profiles;
create policy "profile self or admins read" on public.dgs_profiles for select to authenticated using (id=auth.uid() or public.dgs_is_admin());
drop policy if exists "users read own role permissions" on public.dgs_role_permissions;
create policy "users read own role permissions" on public.dgs_role_permissions for select to authenticated using (exists(select 1 from public.dgs_profiles p where p.id=auth.uid() and p.status='active'));
drop policy if exists "users read own app permissions" on public.dgs_user_permissions;
create policy "users read own app permissions" on public.dgs_user_permissions for select to authenticated using (user_id=auth.uid() or public.dgs_is_admin());
drop policy if exists "admins read audit" on public.dgs_audit_log;
create policy "admins read audit" on public.dgs_audit_log for select to authenticated using (public.dgs_is_admin());
drop policy if exists "users read own tasks" on public.dgs_tasks;
create policy "users read own tasks" on public.dgs_tasks for select to authenticated using (assigned_to=auth.uid() or public.dgs_is_admin());
drop policy if exists "admins manage tasks" on public.dgs_tasks;
create policy "admins manage tasks" on public.dgs_tasks for all to authenticated using (public.dgs_is_admin()) with check (public.dgs_is_admin());
drop policy if exists "users insert own inspections" on public.dgs_inspections;
create policy "users insert own inspections" on public.dgs_inspections for insert to authenticated with check (user_id=auth.uid() and public.dgs_has_app_access('plant_checks'));
drop policy if exists "users read permitted inspections" on public.dgs_inspections;
create policy "users read permitted inspections" on public.dgs_inspections for select to authenticated using (user_id=auth.uid() or public.dgs_is_admin());

-- No client-side writes to profiles, role permissions, user permissions or audit log.
revoke all on public.dgs_profiles from anon, authenticated;
grant select on public.dgs_profiles to authenticated;
revoke insert, update, delete on public.dgs_role_permissions from anon, authenticated;
grant select on public.dgs_role_permissions to authenticated;
revoke insert, update, delete on public.dgs_user_permissions from anon, authenticated;
grant select on public.dgs_user_permissions to authenticated;
revoke insert, update, delete on public.dgs_audit_log from anon, authenticated;
grant select on public.dgs_audit_log to authenticated;
grant select on public.dgs_tasks to authenticated;
grant insert, update, delete on public.dgs_tasks to authenticated;
grant select, insert on public.dgs_inspections to authenticated;

-- Bootstrap: after the first trusted account signs up, run this manually with its email:
-- update public.dgs_profiles set role='Super Admin', status='active' where email='YOUR-ADMIN-EMAIL';
