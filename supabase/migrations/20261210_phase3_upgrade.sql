-- ============================================================================
-- EduCore SIM — Phase 3 Enterprise Additive Migration (2026-12-10)
-- Aturan: Hanya CREATE TABLE IF NOT EXISTS, CREATE INDEX IF NOT EXISTS,
--        ALTER TABLE ... ENABLE ROW LEVEL SECURITY, dan idempotent RLS policies.
--        Tidak ada DROP, RENAME, ALTER COLUMN TYPE, atau perubahan tabel lama.
-- ============================================================================

-- ============================================================================
-- MODUL 3 — Perpustakaan Digital (library_books & library_loans)
-- ============================================================================
create table if not exists public.library_books (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  author text,
  isbn text unique,
  category text,
  total_copies int not null default 1 check (total_copies >= 0),
  available_copies int not null default 1 check (available_copies >= 0),
  cover_key text,
  created_at timestamptz not null default now()
);

create index if not exists idx_library_books_category
  on public.library_books(category);

alter table public.library_books enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'library_books'
      and policyname = 'library_books_authenticated_read'
  ) then
    create policy library_books_authenticated_read
      on public.library_books
      for select
      using (auth.uid() is not null);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'library_books'
      and policyname = 'library_books_super_admin_all'
  ) then
    create policy library_books_super_admin_all
      on public.library_books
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

create table if not exists public.library_loans (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.library_books(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete cascade,
  borrowed_at date not null default current_date,
  due_at date not null,
  returned_at date,
  fine_amount numeric(10,2) not null default 0,
  status text not null default 'borrowed' check (status in ('borrowed','returned','overdue','lost')),
  handled_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create index if not exists idx_loans_student on public.library_loans(student_id);
create index if not exists idx_loans_status on public.library_loans(status);

alter table public.library_loans enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'library_loans'
      and policyname = 'library_loans_super_admin_all'
  ) then
    create policy library_loans_super_admin_all
      on public.library_loans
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
    where schemaname = 'public' and tablename = 'library_loans'
      and policyname = 'library_loans_siswa_read_own'
  ) then
    create policy library_loans_siswa_read_own
      on public.library_loans
      for select
      using (
        exists (
          select 1 from public.students s
          where s.id = library_loans.student_id
            and s.profile_id = auth.uid()
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'library_loans'
      and policyname = 'library_loans_wali_read_children'
  ) then
    create policy library_loans_wali_read_children
      on public.library_loans
      for select
      using (
        exists (
          select 1 from public.students s
          where s.id = library_loans.student_id
            and s.guardian_id = auth.uid()
        )
      );
  end if;
end $$;

-- ============================================================================
-- MODUL 4 — Ekstrakurikuler
-- ============================================================================
create table if not exists public.extracurriculars (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  schedule_day smallint check (schedule_day between 1 and 6),
  schedule_time time,
  coach_id uuid references public.profiles(id),
  capacity int,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.extracurriculars enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'extracurriculars'
      and policyname = 'extracurriculars_active_read'
  ) then
    create policy extracurriculars_active_read
      on public.extracurriculars
      for select
      using (auth.uid() is not null and is_active = true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'extracurriculars'
      and policyname = 'extracurriculars_super_admin_all'
  ) then
    create policy extracurriculars_super_admin_all
      on public.extracurriculars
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
    where schemaname = 'public' and tablename = 'extracurriculars'
      and policyname = 'extracurriculars_coach_update'
  ) then
    create policy extracurriculars_coach_update
      on public.extracurriculars
      for update
      using (coach_id = auth.uid())
      with check (coach_id = auth.uid());
  end if;
end $$;

create table if not exists public.extracurricular_members (
  id uuid primary key default gen_random_uuid(),
  extracurricular_id uuid not null references public.extracurriculars(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  status text not null default 'active' check (status in ('active','inactive')),
  joined_at timestamptz not null default now(),
  unique (extracurricular_id, student_id)
);

create index if not exists idx_ekskul_members_ekskul
  on public.extracurricular_members(extracurricular_id);

alter table public.extracurricular_members enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'extracurricular_members'
      and policyname = 'ekskul_members_staff_read'
  ) then
    create policy ekskul_members_staff_read
      on public.extracurricular_members
      for select
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid()
            and p.role in ('super_admin', 'guru', 'guru_bk', 'kepala_sekolah')
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'extracurricular_members'
      and policyname = 'ekskul_members_super_admin_all'
  ) then
    create policy ekskul_members_super_admin_all
      on public.extracurricular_members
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
    where schemaname = 'public' and tablename = 'extracurricular_members'
      and policyname = 'ekskul_members_siswa_own'
  ) then
    create policy ekskul_members_siswa_own
      on public.extracurricular_members
      for all
      using (
        exists (
          select 1 from public.students s
          where s.id = extracurricular_members.student_id
            and s.profile_id = auth.uid()
        )
      )
      with check (
        exists (
          select 1 from public.students s
          where s.id = extracurricular_members.student_id
            and s.profile_id = auth.uid()
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'extracurricular_members'
      and policyname = 'ekskul_members_wali_read_children'
  ) then
    create policy ekskul_members_wali_read_children
      on public.extracurricular_members
      for select
      using (
        exists (
          select 1 from public.students s
          where s.id = extracurricular_members.student_id
            and s.guardian_id = auth.uid()
        )
      );
  end if;
end $$;

create table if not exists public.extracurricular_attendance (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.extracurricular_members(id) on delete cascade,
  date date not null,
  status text not null check (status in ('hadir','sakit','izin','alpha')),
  recorded_by uuid references public.profiles(id),
  unique (member_id, date)
);

alter table public.extracurricular_attendance enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'extracurricular_attendance'
      and policyname = 'ekskul_att_staff_all'
  ) then
    create policy ekskul_att_staff_all
      on public.extracurricular_attendance
      for all
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid()
            and p.role in ('super_admin', 'guru')
        )
      )
      with check (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid()
            and p.role in ('super_admin', 'guru')
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'extracurricular_attendance'
      and policyname = 'ekskul_att_siswa_wali_read'
  ) then
    create policy ekskul_att_siswa_wali_read
      on public.extracurricular_attendance
      for select
      using (
        exists (
          select 1
          from public.extracurricular_members em
          join public.students s on s.id = em.student_id
          where em.id = extracurricular_attendance.member_id
            and (s.profile_id = auth.uid() or s.guardian_id = auth.uid())
        )
      );
  end if;
end $$;

-- ============================================================================
-- MODUL 5 — Manajemen Aset Sarpras
-- ============================================================================
create table if not exists public.assets (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text,
  code text unique,
  location text,
  condition text not null default 'baik' check (condition in ('baik','rusak_ringan','rusak_berat')),
  quantity int not null default 1 check (quantity >= 0),
  purchase_date date,
  purchase_price numeric(12,2),
  photo_key text,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists idx_assets_category on public.assets(category);

alter table public.assets enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'assets'
      and policyname = 'assets_staff_read'
  ) then
    create policy assets_staff_read
      on public.assets
      for select
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid()
            and p.role in ('super_admin', 'guru', 'guru_bk', 'kepala_sekolah')
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'assets'
      and policyname = 'assets_super_admin_all'
  ) then
    create policy assets_super_admin_all
      on public.assets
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

-- ============================================================================
-- MODUL 6 — Disiplin & Prestasi Siswa
-- ============================================================================
create table if not exists public.student_records (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  record_type text not null check (record_type in ('pelanggaran','prestasi')),
  title text not null,
  description text,
  points int not null default 0,
  recorded_by uuid not null references public.profiles(id),
  occurred_at date not null default current_date,
  created_at timestamptz not null default now()
);

create index if not exists idx_records_student_type
  on public.student_records(student_id, record_type);

alter table public.student_records enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'student_records'
      and policyname = 'student_records_bk_admin_all'
  ) then
    create policy student_records_bk_admin_all
      on public.student_records
      for all
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid()
            and p.role in ('super_admin', 'guru_bk')
        )
      )
      with check (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid()
            and p.role in ('super_admin', 'guru_bk')
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'student_records'
      and policyname = 'student_records_kepsek_read'
  ) then
    create policy student_records_kepsek_read
      on public.student_records
      for select
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role = 'kepala_sekolah'
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'student_records'
      and policyname = 'student_records_siswa_own'
  ) then
    create policy student_records_siswa_own
      on public.student_records
      for select
      using (
        exists (
          select 1 from public.students s
          where s.id = student_records.student_id
            and s.profile_id = auth.uid()
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'student_records'
      and policyname = 'student_records_wali_children'
  ) then
    create policy student_records_wali_children
      on public.student_records
      for select
      using (
        exists (
          select 1 from public.students s
          where s.id = student_records.student_id
            and s.guardian_id = auth.uid()
        )
      );
  end if;
end $$;

-- ============================================================================
-- MODUL 7 — Kalender Akademik & Pengaturan Sekolah
-- ============================================================================
create table if not exists public.academic_events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  event_type text not null default 'umum' check (event_type in ('umum','ujian','libur','kegiatan')),
  start_date date not null,
  end_date date not null,
  target_roles text[] not null default array['super_admin','guru','guru_bk','siswa','wali_murid','kepala_sekolah'],
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create index if not exists idx_events_date
  on public.academic_events(start_date, end_date);

alter table public.academic_events enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'academic_events'
      and policyname = 'academic_events_leadership_all'
  ) then
    create policy academic_events_leadership_all
      on public.academic_events
      for all
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid()
            and p.role in ('super_admin', 'kepala_sekolah')
        )
      )
      with check (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid()
            and p.role in ('super_admin', 'kepala_sekolah')
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'academic_events'
      and policyname = 'academic_events_role_read'
  ) then
    create policy academic_events_role_read
      on public.academic_events
      for select
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid()
            and p.role::text = any(academic_events.target_roles)
        )
      );
  end if;
end $$;

create table if not exists public.school_settings (
  id int primary key default 1 check (id = 1),
  school_name text not null default 'EduCore SIM',
  school_address text,
  school_phone text,
  school_email text,
  headmaster_name text,
  logo_key text,
  motto text,
  active_academic_year text default '2025/2026',
  updated_at timestamptz not null default now()
);

alter table public.school_settings enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'school_settings'
      and policyname = 'school_settings_authenticated_read'
  ) then
    create policy school_settings_authenticated_read
      on public.school_settings
      for select
      using (auth.uid() is not null);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'school_settings'
      and policyname = 'school_settings_super_admin_all'
  ) then
    create policy school_settings_super_admin_all
      on public.school_settings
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

insert into public.school_settings (id, school_name, active_academic_year)
values (1, 'EduCore SIM', '2026/2027')
on conflict (id) do nothing;

-- ============================================================================
-- MODUL 8 — Kehadiran Guru
-- ============================================================================
create table if not exists public.teacher_attendances (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  date date not null,
  check_in timestamptz,
  check_out timestamptz,
  status text not null default 'hadir' check (status in ('hadir','sakit','izin','dinas_luar','alpha')),
  note text,
  unique (teacher_id, date)
);

create index if not exists idx_teacher_att_date
  on public.teacher_attendances(date);

alter table public.teacher_attendances enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'teacher_attendances'
      and policyname = 'teacher_att_super_admin_all'
  ) then
    create policy teacher_att_super_admin_all
      on public.teacher_attendances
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
    where schemaname = 'public' and tablename = 'teacher_attendances'
      and policyname = 'teacher_att_kepsek_read'
  ) then
    create policy teacher_att_kepsek_read
      on public.teacher_attendances
      for select
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role = 'kepala_sekolah'
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'teacher_attendances'
      and policyname = 'teacher_att_guru_own'
  ) then
    create policy teacher_att_guru_own
      on public.teacher_attendances
      for all
      using (teacher_id = auth.uid())
      with check (teacher_id = auth.uid());
  end if;
end $$;
