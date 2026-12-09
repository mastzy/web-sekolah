-- ============================================================================
-- EduCore SIM — Enterprise Stage 2 Additive Migration (2026-12-09)
-- Aturan: Hanya CREATE TABLE IF NOT EXISTS, CREATE INDEX IF NOT EXISTS,
--        ALTER TABLE ... ENABLE ROW LEVEL SECURITY, dan idempotent RLS policies.
--        Tidak ada DROP, RENAME, ALTER COLUMN TYPE, atau perubahan tabel lama.
-- ============================================================================

-- 1. Jadwal pelajaran mingguan (Modul 2A & 2B)
create table if not exists public.schedules (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  subject text not null,
  day_of_week smallint not null check (day_of_week between 1 and 6),
  start_time time not null,
  end_time time not null,
  teacher_id uuid references public.profiles(id),
  room text,
  created_at timestamptz not null default now()
);

create index if not exists idx_schedules_class_day
  on public.schedules(class_id, day_of_week);

alter table public.schedules enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'schedules'
      and policyname = 'schedules_super_admin_all'
  ) then
    create policy schedules_super_admin_all
      on public.schedules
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
    where schemaname = 'public' and tablename = 'schedules'
      and policyname = 'schedules_staff_read'
  ) then
    create policy schedules_staff_read
      on public.schedules
      for select
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid()
            and p.role in ('guru', 'guru_bk', 'kepala_sekolah')
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'schedules'
      and policyname = 'schedules_siswa_read_own_class'
  ) then
    create policy schedules_siswa_read_own_class
      on public.schedules
      for select
      using (
        exists (
          select 1 from public.students s
          where s.class_id = schedules.class_id
            and s.profile_id = auth.uid()
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'schedules'
      and policyname = 'schedules_wali_read_child_class'
  ) then
    create policy schedules_wali_read_child_class
      on public.schedules
      for select
      using (
        exists (
          select 1 from public.students s
          where s.class_id = schedules.class_id
            and s.guardian_id = auth.uid()
        )
      );
  end if;
end $$;

-- 2. Bank materi pembelajaran (Modul 2A & 2D)
create table if not exists public.materials (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  subject text not null,
  title text not null,
  description text,
  link_url text,
  file_key text,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create index if not exists idx_materials_class
  on public.materials(class_id);

alter table public.materials enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'materials'
      and policyname = 'materials_super_admin_all'
  ) then
    create policy materials_super_admin_all
      on public.materials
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
    where schemaname = 'public' and tablename = 'materials'
      and policyname = 'materials_guru_select'
  ) then
    create policy materials_guru_select
      on public.materials
      for select
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role in ('guru', 'kepala_sekolah')
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'materials'
      and policyname = 'materials_guru_write'
  ) then
    create policy materials_guru_write
      on public.materials
      for insert
      with check (
        created_by = auth.uid()
        and exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role = 'guru'
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'materials'
      and policyname = 'materials_guru_update_delete'
  ) then
    create policy materials_guru_update_delete
      on public.materials
      for update
      using (created_by = auth.uid())
      with check (created_by = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'materials'
      and policyname = 'materials_guru_delete'
  ) then
    create policy materials_guru_delete
      on public.materials
      for delete
      using (created_by = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'materials'
      and policyname = 'materials_siswa_read_own_class'
  ) then
    create policy materials_siswa_read_own_class
      on public.materials
      for select
      using (
        exists (
          select 1 from public.students s
          where s.class_id = materials.class_id
            and s.profile_id = auth.uid()
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'materials'
      and policyname = 'materials_wali_read_child_class'
  ) then
    create policy materials_wali_read_child_class
      on public.materials
      for select
      using (
        exists (
          select 1 from public.students s
          where s.class_id = materials.class_id
            and s.guardian_id = auth.uid()
        )
      );
  end if;
end $$;

-- 3. Tugas kelas (Modul 2A & 2D)
create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  material_id uuid references public.materials(id) on delete set null,
  class_id uuid not null references public.classes(id) on delete cascade,
  subject text not null,
  title text not null,
  instructions text not null,
  due_date timestamptz,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create index if not exists idx_assignments_class
  on public.assignments(class_id);

alter table public.assignments enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'assignments'
      and policyname = 'assignments_super_admin_all'
  ) then
    create policy assignments_super_admin_all
      on public.assignments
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
    where schemaname = 'public' and tablename = 'assignments'
      and policyname = 'assignments_guru_select'
  ) then
    create policy assignments_guru_select
      on public.assignments
      for select
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role in ('guru', 'kepala_sekolah')
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'assignments'
      and policyname = 'assignments_guru_insert'
  ) then
    create policy assignments_guru_insert
      on public.assignments
      for insert
      with check (
        created_by = auth.uid()
        and exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role = 'guru'
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'assignments'
      and policyname = 'assignments_guru_update'
  ) then
    create policy assignments_guru_update
      on public.assignments
      for update
      using (created_by = auth.uid())
      with check (created_by = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'assignments'
      and policyname = 'assignments_guru_delete'
  ) then
    create policy assignments_guru_delete
      on public.assignments
      for delete
      using (created_by = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'assignments'
      and policyname = 'assignments_siswa_read_own_class'
  ) then
    create policy assignments_siswa_read_own_class
      on public.assignments
      for select
      using (
        exists (
          select 1 from public.students s
          where s.class_id = assignments.class_id
            and s.profile_id = auth.uid()
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'assignments'
      and policyname = 'assignments_wali_read_child_class'
  ) then
    create policy assignments_wali_read_child_class
      on public.assignments
      for select
      using (
        exists (
          select 1 from public.students s
          where s.class_id = assignments.class_id
            and s.guardian_id = auth.uid()
        )
      );
  end if;
end $$;

-- 4. Status pengumpulan tugas siswa (Modul 2A & 2D)
create table if not exists public.assignment_submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','submitted')),
  submitted_at timestamptz,
  note text,
  unique (assignment_id, student_id)
);

create index if not exists idx_submissions_student
  on public.assignment_submissions(student_id);

alter table public.assignment_submissions enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'assignment_submissions'
      and policyname = 'submissions_staff_read'
  ) then
    create policy submissions_staff_read
      on public.assignment_submissions
      for select
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid()
            and p.role in ('super_admin', 'guru', 'kepala_sekolah')
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'assignment_submissions'
      and policyname = 'submissions_siswa_own_all'
  ) then
    create policy submissions_siswa_own_all
      on public.assignment_submissions
      for all
      using (
        exists (
          select 1 from public.students s
          where s.id = assignment_submissions.student_id
            and s.profile_id = auth.uid()
        )
      )
      with check (
        exists (
          select 1 from public.students s
          where s.id = assignment_submissions.student_id
            and s.profile_id = auth.uid()
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'assignment_submissions'
      and policyname = 'submissions_wali_read_child'
  ) then
    create policy submissions_wali_read_child
      on public.assignment_submissions
      for select
      using (
        exists (
          select 1 from public.students s
          where s.id = assignment_submissions.student_id
            and s.guardian_id = auth.uid()
        )
      );
  end if;
end $$;

-- 5. Pengumuman sekolah (Modul 5C)
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  content text not null,
  target_roles text[] not null default array['super_admin','guru','guru_bk','siswa','wali_murid','kepala_sekolah'],
  is_active boolean not null default true,
  published_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create index if not exists idx_announcements_active
  on public.announcements(is_active, created_at desc);

alter table public.announcements enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'announcements'
      and policyname = 'announcements_leadership_all'
  ) then
    create policy announcements_leadership_all
      on public.announcements
      for all
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid()
            and p.role in ('kepala_sekolah', 'super_admin')
        )
      )
      with check (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid()
            and p.role in ('kepala_sekolah', 'super_admin')
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'announcements'
      and policyname = 'announcements_role_read_active'
  ) then
    create policy announcements_role_read_active
      on public.announcements
      for select
      using (
        is_active = true
        and exists (
          select 1 from public.profiles p
          where p.id = auth.uid()
            and p.role::text = any(announcements.target_roles)
        )
      );
  end if;
end $$;
