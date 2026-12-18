-- Ayansh Overseas Consultancy: student accounts, documents and application status
-- Run this once in the Supabase SQL editor for the project.
-- Security model: Supabase Auth owns passwords (hashed by Supabase, never stored here).
-- Row Level Security ensures each student can only see and change their own rows.
-- Students cannot set their own application or document status; staff update status
-- in the Supabase dashboard (Table Editor), which bypasses RLS with the service role.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  mobile text not null default '',
  email text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references auth.users (id) on delete cascade,
  destination text not null default 'United Kingdom',
  course text not null default '',
  intake text not null default '',
  status text not null default 'submitted'
    check (status in ('submitted','under_review','documents_needed','application_sent','offer_received','visa_stage','enrolled','closed')),
  counsellor_notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references auth.users (id) on delete cascade,
  application_id uuid references public.applications (id) on delete set null,
  document_type text not null default 'other'
    check (document_type in ('passport','transcript','degree_certificate','english_test','cv','statement_of_purpose','financial','other')),
  file_name text not null,
  storage_path text not null unique,
  mime_type text not null default '',
  size_bytes bigint not null default 0 check (size_bytes >= 0 and size_bytes <= 10485760),
  status text not null default 'uploaded'
    check (status in ('uploaded','under_review','accepted','rejected','reupload_requested')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists applications_student_idx on public.applications (student_id, created_at desc);
create index if not exists documents_student_idx on public.documents (student_id, created_at desc);

alter table public.profiles enable row level security;
alter table public.applications enable row level security;
alter table public.documents enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select to authenticated using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "applications_select_own" on public.applications;
create policy "applications_select_own" on public.applications
  for select to authenticated using (auth.uid() = student_id);

drop policy if exists "applications_insert_own" on public.applications;
create policy "applications_insert_own" on public.applications
  for insert to authenticated
  with check (auth.uid() = student_id and status = 'submitted' and counsellor_notes = '');

drop policy if exists "documents_select_own" on public.documents;
create policy "documents_select_own" on public.documents
  for select to authenticated using (auth.uid() = student_id);

drop policy if exists "documents_insert_own" on public.documents;
create policy "documents_insert_own" on public.documents
  for insert to authenticated
  with check (
    auth.uid() = student_id
    and status = 'uploaded'
    and storage_path like auth.uid()::text || '/%'
  );

drop policy if exists "documents_delete_own" on public.documents;
create policy "documents_delete_own" on public.documents
  for delete to authenticated using (auth.uid() = student_id);

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists applications_set_updated_at on public.applications;
create trigger applications_set_updated_at before update on public.applications
  for each row execute function public.set_updated_at();

drop trigger if exists documents_set_updated_at on public.documents;
create trigger documents_set_updated_at before update on public.documents
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_student()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, mobile, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.raw_user_meta_data ->> 'mobile', ''),
    coalesce(new.email, '')
  )
  on conflict (id) do update
    set full_name = excluded.full_name,
        mobile = excluded.mobile,
        email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_student();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'student-documents',
  'student-documents',
  false,
  10485760,
  array['application/pdf','image/jpeg','image/png','image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 10485760,
      allowed_mime_types = array['application/pdf','image/jpeg','image/png','image/webp'];

drop policy if exists "student_documents_select_own" on storage.objects;
create policy "student_documents_select_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'student-documents' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "student_documents_insert_own" on storage.objects;
create policy "student_documents_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'student-documents' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "student_documents_delete_own" on storage.objects;
create policy "student_documents_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'student-documents' and (storage.foldername(name))[1] = auth.uid()::text);
