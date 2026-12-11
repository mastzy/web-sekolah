-- Phase 10 Part 4: Modul 14 (Multi-Language Content) & Modul 15C (User Consents)
create table if not exists public.content_translations (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (
    entity_type in ('news_article', 'announcement', 'course', 'lesson', 'career_resource', 'survey', 'material')
  ),
  entity_id uuid not null,
  locale text not null check (locale in ('id', 'en')),
  title text,
  content text,
  status text not null default 'draft' check (status in ('draft', 'published')),
  translated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (entity_type, entity_id, locale)
);

create index if not exists idx_translations_entity
  on public.content_translations(entity_type, entity_id);

alter table public.content_translations enable row level security;

drop policy if exists "content_translations_read" on public.content_translations;
create policy "content_translations_read"
  on public.content_translations
  for select
  to authenticated
  using (
    status = 'published'
    or public.current_user_role() in ('super_admin', 'kepala_sekolah', 'guru', 'guru_bk')
  );

drop policy if exists "content_translations_write_staff" on public.content_translations;
create policy "content_translations_write_staff"
  on public.content_translations
  for all
  to authenticated
  using (
    public.current_user_role() in ('super_admin', 'kepala_sekolah', 'guru')
  )
  with check (
    public.current_user_role() in ('super_admin', 'kepala_sekolah', 'guru')
  );

create table if not exists public.user_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  consent_type text not null check (
    consent_type in ('privacy_terms', 'wellbeing_tracker', 'ai_processing', 'data_export')
  ),
  consented boolean not null default false,
  policy_version text not null default '2026-12-10',
  consented_at timestamptz not null default now(),
  unique (user_id, consent_type)
);

create index if not exists idx_user_consents_user
  on public.user_consents(user_id, consent_type);

alter table public.user_consents enable row level security;

drop policy if exists "user_consents_own_read" on public.user_consents;
create policy "user_consents_own_read"
  on public.user_consents
  for select
  to authenticated
  using (
    user_id = auth.uid()
    or public.current_user_role() = 'super_admin'
  );

drop policy if exists "user_consents_own_write" on public.user_consents;
create policy "user_consents_own_write"
  on public.user_consents
  for all
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
