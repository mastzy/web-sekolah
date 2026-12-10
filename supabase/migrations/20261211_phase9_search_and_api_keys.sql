-- ============================================================================
-- EduCore SIM — Phase 9 Additive Migration (2026-12-11)
-- Modul 3A: Search 2.0 (pg_trgm + Full-Text/Trigram Indexes + search_students RPC)
-- Modul 4A: Developer API Keys & Request Logs (api_keys, api_requests_log)
-- Aturan: Additive ONLY. Tidak mengubah/menghapus tabel lama.
--         Tidak mengaktifkan pgvector/embeddings (menunggu konfirmasi user).
-- ============================================================================

-- 1. Ekstensi pg_trgm untuk pencarian fuzzy/trigram cepat & typo-tolerant
create extension if not exists pg_trgm;

-- 2. Index trigram GIN untuk entitas Search 2.0
create index if not exists idx_profiles_full_name_trgm
  on public.profiles using gin (full_name gin_trgm_ops);

create index if not exists idx_profiles_nisn_trgm
  on public.profiles using gin (nisn gin_trgm_ops);

create index if not exists idx_profiles_nip_trgm
  on public.profiles using gin (nip gin_trgm_ops);

create index if not exists idx_announcements_title_trgm
  on public.announcements using gin (title gin_trgm_ops);

create index if not exists idx_announcements_content_trgm
  on public.announcements using gin (content gin_trgm_ops);

create index if not exists idx_materials_title_trgm
  on public.materials using gin (title gin_trgm_ops);

create index if not exists idx_materials_desc_trgm
  on public.materials using gin (description gin_trgm_ops);

create index if not exists idx_library_books_title_trgm
  on public.library_books using gin (title gin_trgm_ops);

create index if not exists idx_library_books_author_trgm
  on public.library_books using gin (author gin_trgm_ops);

create index if not exists idx_library_books_isbn_trgm
  on public.library_books using gin (isbn gin_trgm_ops);

create index if not exists idx_assets_name_trgm
  on public.assets using gin (name gin_trgm_ops);

create index if not exists idx_assets_code_trgm
  on public.assets using gin (code gin_trgm_ops);

create index if not exists idx_service_tickets_title_trgm
  on public.service_tickets using gin (title gin_trgm_ops);

create index if not exists idx_service_tickets_desc_trgm
  on public.service_tickets using gin (description gin_trgm_ops);

create index if not exists idx_invoices_receipt_code_trgm
  on public.invoices using gin (receipt_code gin_trgm_ops);

-- 3. Fungsi RPC search_students(q text, lim int)
--    Menghindari staleness materialized view & tetap mematuhi RLS (SECURITY INVOKER)
create or replace function public.search_students(q text, lim int default 20)
returns table (
  student_id uuid,
  profile_id uuid,
  full_name text,
  nisn text,
  class_id uuid,
  class_name text,
  is_active boolean,
  rank real
)
language sql
stable
security invoker
as $$
  with query_clean as (
    select trim(coalesce(q, '')) as term
  )
  select
    s.id as student_id,
    p.id as profile_id,
    p.full_name,
    p.nisn,
    s.class_id,
    coalesce(c.name, '-') as class_name,
    s.is_active,
    greatest(
      similarity(p.full_name, qc.term),
      similarity(coalesce(p.nisn, ''), qc.term),
      case
        when p.full_name ilike ('%' || qc.term || '%') then 0.85
        when coalesce(p.nisn, '') ilike ('%' || qc.term || '%') then 0.90
        else 0.0
      end
    )::real as rank
  from query_clean qc
  join public.students s on true
  join public.profiles p on p.id = s.profile_id
  left join public.classes c on c.id = s.class_id
  where length(qc.term) >= 2
    and (
      p.full_name % qc.term
      or p.full_name ilike ('%' || qc.term || '%')
      or coalesce(p.nisn, '') % qc.term
      or coalesce(p.nisn, '') ilike ('%' || qc.term || '%')
      or coalesce(c.name, '') ilike ('%' || qc.term || '%')
    )
  order by rank desc, p.full_name asc
  limit greatest(1, least(coalesce(lim, 20), 100));
$$;

grant execute on function public.search_students(text, int) to authenticated;

-- 4. Flag publikasi portal dokumentasi developer (/developers) di school_settings
alter table public.school_settings
  add column if not exists developers_portal_published boolean not null default false;

-- 5. Tabel API Keys untuk akses eksternal read-only (/api/v1/*)
create table if not exists public.api_keys (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  key_hash text not null unique,
  key_prefix text not null,
  scopes text[] not null default array[]::text[],
  rate_limit_per_hour int not null default 100,
  is_active boolean not null default true,
  last_used_at timestamptz,
  expires_at timestamptz,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create index if not exists idx_api_keys_prefix on public.api_keys(key_prefix);

alter table public.api_keys enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'api_keys'
      and policyname = 'api_keys_super_admin_all'
  ) then
    create policy api_keys_super_admin_all
      on public.api_keys
      for all
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role = 'super_admin'
        )
      )
      with check (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role = 'super_admin'
        )
      );
  end if;
end $$;

-- 6. Tabel Log Permintaan Developer API (/api/v1/*)
create table if not exists public.api_requests_log (
  id bigint generated always as identity primary key,
  api_key_id uuid references public.api_keys(id) on delete set null,
  endpoint text not null,
  method text not null,
  status_code int not null,
  duration_ms int not null,
  ip text,
  created_at timestamptz not null default now()
);

create index if not exists idx_api_logs_key
  on public.api_requests_log(api_key_id, created_at desc);

alter table public.api_requests_log enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'api_requests_log'
      and policyname = 'api_logs_super_admin_read'
  ) then
    create policy api_logs_super_admin_read
      on public.api_requests_log
      for select
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role = 'super_admin'
        )
      );
  end if;
end $$;
