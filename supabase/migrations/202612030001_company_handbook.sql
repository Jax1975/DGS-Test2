-- DGS V82 Company Handbook: revisions, company-wide assignments, notifications and acknowledgements.
-- Run ONLY in the V82 Supabase project.

create table if not exists public.dgs_handbook_revisions (
  id uuid primary key default gen_random_uuid(),
  revision_number text not null unique,
  title text not null default 'DGS Company Handbook',
  issue_date date not null,
  revision_notes text not null default '',
  storage_path text not null unique,
  is_current boolean not null default false,
  published_by uuid references auth.users(id) on delete set null,
  published_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create unique index if not exists dgs_handbook_one_current_idx
  on public.dgs_handbook_revisions (is_current) where is_current = true;

create table if not exists public.dgs_handbook_assignments (
  id uuid primary key default gen_random_uuid(),
  revision_id uuid not null references public.dgs_handbook_revisions(id) on delete restrict,
  user_id uuid not null references public.dgs_profiles(id) on delete cascade,
  task_id uuid references public.dgs_tasks(id) on delete set null,
  due_date date not null,
  status text not null default 'Open' check (status in ('Open','Completed')),
  assigned_at timestamptz not null default now(),
  unique (revision_id, user_id)
);
create index if not exists dgs_handbook_assignments_user_idx
  on public.dgs_handbook_assignments(user_id, status, due_date);

create table if not exists public.dgs_handbook_acknowledgements (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null unique references public.dgs_handbook_assignments(id) on delete restrict,
  revision_id uuid not null references public.dgs_handbook_revisions(id) on delete restrict,
  user_id uuid not null references public.dgs_profiles(id) on delete restrict,
  acknowledgement_text text not null default 'I confirm that I have read and understood this revision of the DGS Company Handbook.',
  acknowledged_at timestamptz not null default now()
);
create index if not exists dgs_handbook_ack_user_idx
  on public.dgs_handbook_acknowledgements(user_id, acknowledged_at desc);

create table if not exists public.dgs_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.dgs_profiles(id) on delete cascade,
  title text not null,
  message text not null,
  app_key text not null default 'handbook',
  related_id uuid,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists dgs_notifications_user_idx
  on public.dgs_notifications(user_id, read_at, created_at desc);

alter table public.dgs_handbook_revisions enable row level security;
alter table public.dgs_handbook_assignments enable row level security;
alter table public.dgs_handbook_acknowledgements enable row level security;
alter table public.dgs_notifications enable row level security;

drop policy if exists "active users read published handbook revisions" on public.dgs_handbook_revisions;
create policy "active users read published handbook revisions"
  on public.dgs_handbook_revisions for select to authenticated
  using (exists(select 1 from public.dgs_profiles p where p.id=auth.uid() and p.status='active'));
drop policy if exists "admins manage handbook revisions" on public.dgs_handbook_revisions;
create policy "admins manage handbook revisions"
  on public.dgs_handbook_revisions for all to authenticated
  using (public.dgs_is_admin()) with check (public.dgs_is_admin());

drop policy if exists "users read own handbook assignments" on public.dgs_handbook_assignments;
create policy "users read own handbook assignments"
  on public.dgs_handbook_assignments for select to authenticated
  using (user_id=auth.uid() or public.dgs_is_admin());
drop policy if exists "admins manage handbook assignments" on public.dgs_handbook_assignments;
create policy "admins manage handbook assignments"
  on public.dgs_handbook_assignments for all to authenticated
  using (public.dgs_is_admin()) with check (public.dgs_is_admin());

drop policy if exists "users read own handbook acknowledgements" on public.dgs_handbook_acknowledgements;
create policy "users read own handbook acknowledgements"
  on public.dgs_handbook_acknowledgements for select to authenticated
  using (user_id=auth.uid() or public.dgs_is_admin());

drop policy if exists "users read own notifications" on public.dgs_notifications;
create policy "users read own notifications"
  on public.dgs_notifications for select to authenticated using (user_id=auth.uid());
drop policy if exists "users mark own notifications read" on public.dgs_notifications;
create policy "users mark own notifications read"
  on public.dgs_notifications for update to authenticated
  using (user_id=auth.uid()) with check (user_id=auth.uid());

revoke all on public.dgs_handbook_revisions, public.dgs_handbook_assignments,
  public.dgs_handbook_acknowledgements, public.dgs_notifications from anon, authenticated;
grant select on public.dgs_handbook_revisions, public.dgs_handbook_assignments,
  public.dgs_handbook_acknowledgements, public.dgs_notifications to authenticated;
grant update(read_at) on public.dgs_notifications to authenticated;

-- Private bucket. Only admins can upload; active employees can read handbook PDFs.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('dgs-handbook', 'dgs-handbook', false, 52428800, array['application/pdf'])
on conflict (id) do update set public=false, file_size_limit=52428800, allowed_mime_types=array['application/pdf'];

drop policy if exists "active employees read handbook PDFs" on storage.objects;
create policy "active employees read handbook PDFs" on storage.objects
  for select to authenticated using (
    bucket_id='dgs-handbook' and exists(
      select 1 from public.dgs_profiles p where p.id=auth.uid() and p.status='active'
    )
  );
drop policy if exists "admins upload handbook PDFs" on storage.objects;
create policy "admins upload handbook PDFs" on storage.objects
  for insert to authenticated with check (bucket_id='dgs-handbook' and public.dgs_is_admin());
drop policy if exists "admins update handbook PDFs" on storage.objects;
create policy "admins update handbook PDFs" on storage.objects
  for update to authenticated using (bucket_id='dgs-handbook' and public.dgs_is_admin())
  with check (bucket_id='dgs-handbook' and public.dgs_is_admin());
drop policy if exists "admins delete handbook PDFs" on storage.objects;
create policy "admins delete handbook PDFs" on storage.objects
  for delete to authenticated using (bucket_id='dgs-handbook' and public.dgs_is_admin());

-- Transactional publish: creates the revision, tasks, assignments and notifications together.
create or replace function public.dgs_publish_handbook(
  p_revision_number text,
  p_issue_date date,
  p_revision_notes text,
  p_storage_path text,
  p_due_date date,
  p_published_by uuid
) returns uuid
language plpgsql security definer set search_path=public
as $$
declare
  v_revision_id uuid;
  v_user record;
  v_task_id uuid;
  v_title text := 'DGS Company Handbook';
begin
  if not exists(select 1 from public.dgs_profiles where id=p_published_by and status='active' and role in ('Super Admin','Admin')) then
    raise exception 'Administrator access required';
  end if;
  if coalesce(trim(p_revision_number),'')='' or p_storage_path !~ '^[A-Za-z0-9._/-]+[.]pdf$' then
    raise exception 'A revision number and valid PDF storage path are required';
  end if;
  if p_due_date is null or p_due_date < current_date then
    raise exception 'The acknowledgement due date must be today or later';
  end if;
  if exists(select 1 from public.dgs_handbook_revisions where revision_number=p_revision_number) then
    raise exception 'That revision number already exists';
  end if;

  update public.dgs_handbook_revisions set is_current=false where is_current=true;
  insert into public.dgs_handbook_revisions(revision_number,title,issue_date,revision_notes,storage_path,is_current,published_by)
  values(trim(p_revision_number),v_title,p_issue_date,coalesce(p_revision_notes,''),p_storage_path,true,p_published_by)
  returning id into v_revision_id;

  for v_user in
    select id, full_name, email from public.dgs_profiles
    where status='active' and role <> 'Client'
    order by full_name
  loop
    insert into public.dgs_tasks(title,description,due_date,status,assigned_to,created_by)
    values ('Read DGS Company Handbook – Revision '||trim(p_revision_number),
      'Read the latest DGS Company Handbook and submit your acknowledgement in the Company Handbook section.',
      p_due_date,'Open',v_user.id,p_published_by)
    returning id into v_task_id;

    insert into public.dgs_handbook_assignments(revision_id,user_id,task_id,due_date)
    values(v_revision_id,v_user.id,v_task_id,p_due_date);

    insert into public.dgs_notifications(user_id,title,message,app_key,related_id)
    values(v_user.id,'New Company Handbook revision',
      'DGS Company Handbook Revision '||trim(p_revision_number)||' has been published. Please read and acknowledge it by '||to_char(p_due_date,'DD Mon YYYY')||'.',
      'handbook',v_revision_id);
  end loop;

  insert into public.dgs_audit_log(actor_id,actor_email,target_email,action,details)
  select p_published_by,p.email,'All active employees','handbook_revision_published',
    jsonb_build_object('revision_id',v_revision_id,'revision_number',trim(p_revision_number),'due_date',p_due_date)
  from public.dgs_profiles p where p.id=p_published_by;

  return v_revision_id;
end;
$$;
revoke all on function public.dgs_publish_handbook(text,date,text,text,date,uuid) from public, anon, authenticated;
grant execute on function public.dgs_publish_handbook(text,date,text,text,date,uuid) to service_role;

-- Transactional acknowledgement: only the assigned, authenticated active employee can complete it.
create or replace function public.dgs_acknowledge_handbook(p_revision_id uuid, p_user_id uuid)
returns timestamptz
language plpgsql security definer set search_path=public
as $$
declare
  v_assignment_id uuid;
  v_task_id uuid;
  v_acknowledged_at timestamptz;
begin
  if not exists(select 1 from public.dgs_profiles where id=p_user_id and status='active') then
    raise exception 'Active employee account required';
  end if;
  select id, task_id into v_assignment_id, v_task_id
  from public.dgs_handbook_assignments
  where revision_id=p_revision_id and user_id=p_user_id
  for update;
  if v_assignment_id is null then raise exception 'No reading task exists for this handbook revision'; end if;
  if exists(select 1 from public.dgs_handbook_acknowledgements where assignment_id=v_assignment_id) then
    select acknowledged_at into v_acknowledged_at from public.dgs_handbook_acknowledgements where assignment_id=v_assignment_id;
    return v_acknowledged_at;
  end if;
  insert into public.dgs_handbook_acknowledgements(assignment_id,revision_id,user_id)
  values(v_assignment_id,p_revision_id,p_user_id)
  returning acknowledged_at into v_acknowledged_at;
  update public.dgs_handbook_assignments set status='Completed' where id=v_assignment_id;
  if v_task_id is not null then update public.dgs_tasks set status='Completed' where id=v_task_id; end if;
  insert into public.dgs_audit_log(actor_id,actor_email,target_user_id,target_email,action,details)
  select p_user_id,p.email,p_user_id,p.email,'handbook_acknowledged',
    jsonb_build_object('revision_id',p_revision_id,'assignment_id',v_assignment_id,'acknowledged_at',v_acknowledged_at)
  from public.dgs_profiles p where p.id=p_user_id;
  return v_acknowledged_at;
end;
$$;
revoke all on function public.dgs_acknowledge_handbook(uuid,uuid) from public, anon, authenticated;
grant execute on function public.dgs_acknowledge_handbook(uuid,uuid) to service_role;

-- If an employee account is approved after the current revision was published,
-- automatically assign that current revision to the newly active employee.
create or replace function public.dgs_assign_current_handbook_to_new_employee()
returns trigger
language plpgsql security definer set search_path=public
as $$
declare
  v_revision public.dgs_handbook_revisions%rowtype;
  v_task_id uuid;
  v_due_date date := current_date + 7;
begin
  if new.status='active'
     and new.role <> 'Client'
     and (tg_op='INSERT' or old.status is distinct from 'active') then
    select * into v_revision from public.dgs_handbook_revisions where is_current=true limit 1;
    if found and not exists(select 1 from public.dgs_handbook_assignments where revision_id=v_revision.id and user_id=new.id) then
      insert into public.dgs_tasks(title,description,due_date,status,assigned_to)
      values('Read DGS Company Handbook – Revision '||v_revision.revision_number,
        'Read the latest DGS Company Handbook and submit your acknowledgement in the Company Handbook section.',
        v_due_date,'Open',new.id)
      returning id into v_task_id;
      insert into public.dgs_handbook_assignments(revision_id,user_id,task_id,due_date)
      values(v_revision.id,new.id,v_task_id,v_due_date);
      insert into public.dgs_notifications(user_id,title,message,app_key,related_id)
      values(new.id,'Company Handbook reading required',
        'Your account is now active. Please read and acknowledge DGS Company Handbook Revision '||v_revision.revision_number||' by '||to_char(v_due_date,'DD Mon YYYY')||'.',
        'handbook',v_revision.id);
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists dgs_assign_current_handbook_on_activation on public.dgs_profiles;
create trigger dgs_assign_current_handbook_on_activation
after insert or update of status on public.dgs_profiles
for each row execute function public.dgs_assign_current_handbook_to_new_employee();
