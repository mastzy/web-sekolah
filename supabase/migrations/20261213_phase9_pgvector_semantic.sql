-- ============================================================================
-- EduCore SIM — Phase 9 Part 3 Additive Migration (2026-12-13)
-- Modul 3B: Semantic Search (pgvector + Gemini Embeddings 768-dim)
-- Modul 5A: Backup ZIP bundle object key column
-- Aturan: Additive ONLY. Tidak mengubah/menghapus tabel lama.
-- ============================================================================

-- 1. Enable pgvector extension
create extension if not exists vector;

-- 2. Embeddings store (768-dim vector from gemini-embedding-2)
create table if not exists public.embeddings (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_id uuid not null,
  content_hash text not null,
  embedding vector(768) not null,
  created_at timestamptz not null default now(),
  unique (entity_type, entity_id)
);

create index if not exists idx_embeddings_vector
  on public.embeddings using ivfflat (embedding vector_cosine_ops)
  with (lists = 100);

create index if not exists idx_embeddings_entity
  on public.embeddings(entity_type, entity_id);

alter table public.embeddings enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'embeddings'
      and policyname = 'embeddings_authenticated_read'
  ) then
    create policy embeddings_authenticated_read
      on public.embeddings
      for select
      using (auth.role() = 'authenticated');
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'embeddings'
      and policyname = 'embeddings_super_admin_write'
  ) then
    create policy embeddings_super_admin_write
      on public.embeddings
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

-- 3. Cosine similarity RPC for authenticated search hydration (RLS on entity tables still enforced by caller)
create or replace function public.match_embeddings(
  query_embedding vector(768),
  match_threshold float default 0.30,
  match_count int default 25,
  filter_types text[] default null
)
returns table (
  entity_type text,
  entity_id uuid,
  similarity float
)
language sql
stable
as $$
  select
    e.entity_type,
    e.entity_id,
    (1 - (e.embedding <=> query_embedding))::float as similarity
  from public.embeddings e
  where (filter_types is null or e.entity_type = any(filter_types))
    and (1 - (e.embedding <=> query_embedding)) >= match_threshold
  order by e.embedding <=> query_embedding
  limit greatest(1, least(match_count, 100));
$$;

grant execute on function public.match_embeddings(vector(768), float, int, text[]) to authenticated;
grant execute on function public.match_embeddings(vector(768), float, int, text[]) to service_role;

-- 4. Additive column on backups for single-file .zip bundle object key
alter table public.backups
  add column if not exists zip_object_key text;
