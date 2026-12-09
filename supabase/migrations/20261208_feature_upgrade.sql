-- ============================================================================
-- EduCore SIM — Additive Feature Upgrade Migration (2026-12-08)
-- Aturan: Hanya CREATE TABLE IF NOT EXISTS, CREATE INDEX IF NOT EXISTS,
--        ALTER TABLE ... ADD COLUMN IF NOT EXISTS, dan RLS Policies.
--        Tidak ada DROP, RENAME, atau ALTER COLUMN TYPE.
-- ============================================================================

-- 1. Kolom catatan pada attendances (Modul 1C)
alter table public.attendances
  add column if not exists note text;

-- 2. Tabel grade_entries untuk Penilaian & Rapor Sementara (Modul 1D)
create table if not exists public.grade_entries (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  class_id uuid not null references public.classes(id),
  subject text not null,
  component text not null check (component in ('tugas', 'uts', 'uas')),
  score numeric(5,2) check (score between 0 and 100),
  recorded_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (student_id, subject, component)
);

create index if not exists idx_grade_entries_student
  on public.grade_entries(student_id);

create index if not exists idx_grade_entries_class_subject
  on public.grade_entries(class_id, subject);

alter table public.grade_entries enable row level security;

-- RLS Policies untuk public.grade_entries (idempotent tanpa DROP)
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'grade_entries'
      and policyname = 'grade_entries_super_admin_all'
  ) then
    create policy grade_entries_super_admin_all
      on public.grade_entries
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

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'grade_entries'
      and policyname = 'grade_entries_guru_select'
  ) then
    create policy grade_entries_guru_select
      on public.grade_entries
      for select
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role = 'guru'
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'grade_entries'
      and policyname = 'grade_entries_guru_insert'
  ) then
    create policy grade_entries_guru_insert
      on public.grade_entries
      for insert
      with check (
        recorded_by = auth.uid()
        and exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role = 'guru'
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'grade_entries'
      and policyname = 'grade_entries_guru_update'
  ) then
    create policy grade_entries_guru_update
      on public.grade_entries
      for update
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role = 'guru'
        )
      )
      with check (
        recorded_by = auth.uid()
        and exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role = 'guru'
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'grade_entries'
      and policyname = 'grade_entries_siswa_read_own'
  ) then
    create policy grade_entries_siswa_read_own
      on public.grade_entries
      for select
      using (
        exists (
          select 1 from public.students s
          where s.id = grade_entries.student_id
            and s.profile_id = auth.uid()
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'grade_entries'
      and policyname = 'grade_entries_wali_read_children'
  ) then
    create policy grade_entries_wali_read_children
      on public.grade_entries
      for select
      using (
        exists (
          select 1 from public.students s
          where s.id = grade_entries.student_id
            and s.guardian_id = auth.uid()
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'grade_entries'
      and policyname = 'grade_entries_kepsek_read'
  ) then
    create policy grade_entries_kepsek_read
      on public.grade_entries
      for select
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role = 'kepala_sekolah'
        )
      );
  end if;
end $$;

-- 3. Tabel parent_access untuk login wali murid (scrypt PIN hash, diakses server-only)
create table if not exists public.parent_access (
  guardian_id uuid primary key references public.profiles(id) on delete cascade,
  pin_hash text not null,
  updated_at timestamptz not null default now()
);

alter table public.parent_access enable row level security;

-- 4. Tabel service_ticket_replies untuk Balasan & Catatan Internal Tiket (Modul 4A)
create table if not exists public.service_ticket_replies (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.service_tickets(id) on delete cascade,
  author_id uuid references public.profiles(id),
  is_internal boolean not null default false,
  message text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_ticket_replies_ticket_id
  on public.service_ticket_replies(ticket_id, created_at);

alter table public.service_ticket_replies enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'service_ticket_replies'
      and policyname = 'ticket_replies_bk_konseling_select'
  ) then
    create policy ticket_replies_bk_konseling_select
      on public.service_ticket_replies
      for select
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role = 'guru_bk'
        )
        and exists (
          select 1 from public.service_tickets st
          where st.id = service_ticket_replies.ticket_id
            and st.ticket_type = 'konseling'
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'service_ticket_replies'
      and policyname = 'ticket_replies_bk_konseling_insert'
  ) then
    create policy ticket_replies_bk_konseling_insert
      on public.service_ticket_replies
      for insert
      with check (
        author_id = auth.uid()
        and exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role = 'guru_bk'
        )
        and exists (
          select 1 from public.service_tickets st
          where st.id = service_ticket_replies.ticket_id
            and st.ticket_type = 'konseling'
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'service_ticket_replies'
      and policyname = 'ticket_replies_admin_facility_select'
  ) then
    create policy ticket_replies_admin_facility_select
      on public.service_ticket_replies
      for select
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role = 'super_admin'
        )
        and exists (
          select 1 from public.service_tickets st
          where st.id = service_ticket_replies.ticket_id
            and st.ticket_type in ('sarpras', 'peminjaman')
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'service_ticket_replies'
      and policyname = 'ticket_replies_admin_facility_insert'
  ) then
    create policy ticket_replies_admin_facility_insert
      on public.service_ticket_replies
      for insert
      with check (
        author_id = auth.uid()
        and exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role = 'super_admin'
        )
        and exists (
          select 1 from public.service_tickets st
          where st.id = service_ticket_replies.ticket_id
            and st.ticket_type in ('sarpras', 'peminjaman')
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'service_ticket_replies'
      and policyname = 'ticket_replies_submitter_public_select'
  ) then
    create policy ticket_replies_submitter_public_select
      on public.service_ticket_replies
      for select
      using (
        is_internal = false
        and exists (
          select 1 from public.service_tickets st
          where st.id = service_ticket_replies.ticket_id
            and st.is_anonymous = false
            and st.submitted_by = auth.uid()
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'service_ticket_replies'
      and policyname = 'ticket_replies_submitter_public_insert'
  ) then
    create policy ticket_replies_submitter_public_insert
      on public.service_ticket_replies
      for insert
      with check (
        is_internal = false
        and author_id = auth.uid()
        and exists (
          select 1 from public.service_tickets st
          where st.id = service_ticket_replies.ticket_id
            and st.is_anonymous = false
            and st.submitted_by = auth.uid()
        )
      );
  end if;
end $$;
