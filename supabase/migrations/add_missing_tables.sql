-- ============================================================================
-- EduCore SIM — Add Missing Tables Migration
-- ============================================================================
-- Menambahkan tabel yang mungkin belum ter-cache di schema supabase.
-- File ini additive: hanya membuat tabel jika belum ada (create table if not exists).
-- Dijalankan ketika terjadi PGRST205 / "schema cache" error.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- TBL: teacher_attendances
-- Catatan: Tabel ini seharusnya sudah ada di migrasi 20261210_phase3_upgrade.sql,
-- namun file ini menjamin eksistensinya untuk menghindari schema cache issues.
-- ----------------------------------------------------------------------------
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

-- Policy: super_admin full access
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
      using (exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and p.role = 'super_admin'
      ));
  end if;
end $$;

-- Policy: kepala_sekolah read access
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'teacher_attendances'
      and policyname = 'teacher_att_kepsek_read'
  ) then
    create policy teacher_att_kepsek_read
      on public.teacher_attendances
      for select
      using (exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and p.role = 'kepala_sekolah'
      ));
  end if;
end $$;

-- Policy: guru own access
do $$
begin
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

-- ----------------------------------------------------------------------------
-- TBL: wellbeing_checkins
-- Catatan: Tabel ini seharusnya sudah ada di migrasi 20261214_phase10_gamification_wellbeing.sql,
-- namun file ini menjamin eksistensinya untuk menghindari schema cache issues.
-- ----------------------------------------------------------------------------
create table if not exists public.wellbeing_checkins (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  checkin_date date not null default current_date,
  mood int check (mood between 1 and 5),
  stress int check (stress between 1 and 5),
  sleep_hours numeric(3,1) check (sleep_hours between 0 and 24),
  notes text,
  is_private boolean not null default true,
  created_at timestamptz not null default now(),
  unique (student_id, checkin_date)
);

create index if not exists idx_wellbeing_student
  on public.wellbeing_checkins(student_id, checkin_date desc);

alter table public.wellbeing_checkins enable row level security;

-- Policy: siswa own access
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'wellbeing_checkins'
      and policyname = 'wellbeing_siswa_own_all'
  ) then
    create policy wellbeing_siswa_own_all on public.wellbeing_checkins for all
      using (
        student_id in (select s.id from public.students s where s.profile_id = auth.uid())
      )
      with check (
        student_id in (select s.id from public.students s where s.profile_id = auth.uid())
      );
  end if;
end $$;

-- Policy: guru_bk shared read (is_private = false)
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'wellbeing_checkins'
      and policyname = 'wellbeing_bk_shared_read'
  ) then
    create policy wellbeing_bk_shared_read on public.wellbeing_checkins for select
      using (
        is_private = false
        and exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role = 'guru_bk'
        )
      );
  end if;
end $$;

-- Policy: wali shared read (is_private = false)
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'wellbeing_checkins'
      and policyname = 'wellbeing_wali_shared_read'
  ) then
    create policy wellbeing_wali_shared_read on public.wellbeing_checkins for select
      using (
        is_private = false
        and student_id in (select s.id from public.students s where s.guardian_id = auth.uid())
      );
  end if;
end $$;

-- Aggregate-only RPC untuk Guru BK, Kepala Sekolah, & Super Admin
create or replace function public.get_wellbeing_aggregates(
  p_days int default 30,
  p_class_id uuid default null
)
returns table (
  checkin_date date,
  class_id uuid,
  class_name text,
  checkin_count bigint,
  avg_mood numeric,
  avg_stress numeric,
  avg_sleep_hours numeric
)
language sql
stable
security definer
set search_path = public
as $$
  select
    w.checkin_date,
    s.class_id,
    c.name as class_name,
    count(*)::bigint as checkin_count,
    round(avg(w.mood)::numeric, 2) as avg_mood,
    round(avg(w.stress)::numeric, 2) as avg_stress,
    round(avg(w.sleep_hours)::numeric, 2) as avg_sleep_hours
  from public.wellbeing_checkins w
  join public.students s on s.id = w.student_id
  left join public.classes c on c.id = s.class_id
  where exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role in ('guru_bk', 'kepala_sekolah', 'super_admin')
    )
    and w.checkin_date >= (current_date - greatest(1, least(p_days, 180)))
    and (p_class_id is null or s.class_id = p_class_id)
  group by w.checkin_date, s.class_id, c.name
  order by w.checkin_date asc;
$$;

grant execute on function public.get_wellbeing_aggregates(int, uuid) to authenticated;
grant execute on function public.get_wellbeing_aggregates(int, uuid) to service_role;

-- ----------------------------------------------------------------------------
-- TBL: school_letters
-- Catatan: Arsip & cetak surat otomatis untuk super_admin / TU.
-- ----------------------------------------------------------------------------
create table if not exists public.school_letters (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  type text not null check (type in ('surat_keterangan_siswa_aktif', 'surat_tugas_guru', 'surat_panggilan_ortu', 'lainnya')),
  recipient_type text not null check (recipient_type in ('siswa', 'guru')),
  recipient_id uuid not null,
  issued_to uuid references public.profiles(id), -- kepala sekolah yang mengetahui
  issue_date date not null default current_date,
  verification_code text not null unique,
  created_at timestamptz not null default now()
);

create index if not exists idx_letter_recipient
  on public.school_letters(recipient_type, recipient_id);

create index if not exists idx_letter_code
  on public.school_letters(verification_code);

alter table public.school_letters enable row level security;

-- Policy: super_admin full access
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'school_letters'
      and policyname = 'school_letter_super_admin_all'
  ) then
    create policy school_letter_super_admin_all on public.school_letters for all
      using (exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and p.role = 'super_admin'
      ));
  end if;
end $$;

-- Policy: kepala_sekolah dapat baca & review
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'school_letters'
      and policyname = 'school_letter_kepsek_read'
  ) then
    create policy school_letter_kepsek_read on public.school_letters for select
      using (exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and p.role = 'kepala_sekolah'
      ));
  end if;
end $$;
end $$;

-- ----------------------------------------------------------------------------
-- TBL: guardian_students
-- Catatan: Daftar anak yang diawasi oleh wali murid (fallback ke relasi profiles.students).
-- Digunakan oleh Switcher Multi-Anak di dashboard wali_murid.
-- ----------------------------------------------------------------------------
create table if not exists public.guardian_students (
  id uuid primary key default gen_random_uuid(),
  guardian_profile_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  relationship text not null default 'orang_taya' check (relationship in ('ayah', 'ibu', 'wali', 'bendahara')),
  is_primary boolean not null default true,
  created_at timestamptz not null default now(),
  unique (guardian_profile_id, student_id)
);

create index if not exists idx_guardian_student
  on public.guardian_students(guardian_profile_id);

create index if not exists idx_guardian_stu_student
  on public.guardian_students(student_id);

alter table public.guardian_students enable row level security;

-- Policy: wali murid dapat melihat anaknya
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'guardian_students'
      and policyname = 'guardian_student_wali_read'
  ) then
    create policy guardian_student_wali_read on public.guardian_students for select
      using (guardian_profile_id = auth.uid());
  end if;
end $$;

-- Policy: super_admin & kepala_sekolah dapat melihat semua
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'guardian_students'
      and policyname = 'guardian_student_admin_read'
  ) then
    create policy guardian_student_admin_read on public.guardian_students for select
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role in ('super_admin', 'kepala_sekolah')
        )
      );
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- TBL: leave_requests
-- Catatan: Tabel pengajuan izin/sakit untuk siswa dan wali murid.
-- ----------------------------------------------------------------------------
create table if not exists public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  wali_id uuid references public.profiles(id) on delete set null,
  type text not null check (type in ('izin', 'sakit')),
  start_date date not null,
  end_date date not null,
  reason text,
  proof_surat text, -- URL atau path bukti surat dokter
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (student_id, start_date, end_date, type)
);

create index if not exists idx_leave_student
  on public.leave_requests(student_id, start_date desc);

alter table public.leave_requests enable row level security;

-- Policy: siswa dapat membuat permintaan izin/sakit sendiri
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'leave_requests'
      and policyname = 'leave_siswa_insert'
  ) then
    create policy leave_siswa_insert on public.leave_requests for insert
      using (auth.uid() = student_id);
  end if;
end $$;

-- Policy: wali dapat melihat permintaan anaknya
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'leave_requests'
      and policyname = 'leave_wali_read'
  ) then
    create policy leave_wali_read on public.leave_requests for select
      using (wali_id = auth.uid());
  end if;
end $$;

-- Policy: guru & admin dapat review
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'leave_requests'
      and policyname = 'leave_guru_admin_review'
  ) then
    create policy leave_guru_admin_review on public.leave_requests for all
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role in ('guru', 'super_admin', 'kepala_sekolah')
        )
      );
  end if;
end $$;

-- Policy: admin dapat update status
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'leave_requests'
      and policyname = 'leave_admin_update_status'
  ) then
    create policy leave_admin_update_status on public.leave_requests for update
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role in ('super_admin', 'kepala_sekolah')
        )
      )
      with check (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role in ('super_admin', 'kepala_sekolah')
        )
      );
  end if;
end $$;
end $$;

-- ----------------------------------------------------------------------------
-- TBL: teacher_journals
-- Catatan: Jurnal mengajar harian untuk guru.
-- ----------------------------------------------------------------------------
create table if not exists public.teacher_journals (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  class_id uuid references public.classes(id) on delete set null,
  subject text not null,
  date date not null,
  period int not null check (period >= 1 and period <= 8),
  topic text,
  absent_summary text,
  notes text,
  created_at timestamptz not null default now(),
  unique (teacher_id, date, period)
);

create index if not exists idx_journal_teacher
  on public.teacher_journals(teacher_id, date desc);

create index if not exists idx_journal_class
  on public.teacher_journals(class_id, date desc);

alter table public.teacher_journals enable row level security;

-- Policy: super_admin full access
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'teacher_journals'
      and policyname = 'teacher_journal_super_admin_all'
  ) then
    create policy teacher_journal_super_admin_all on public.teacher_journals for all
      using (exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and p.role = 'super_admin'
      ));
  end if;
end $$;

-- Policy: kepala_sekolah baca semua
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'teacher_journals'
      and policyname = 'teacher_journal_kepsek_read'
  ) then
    create policy teacher_journal_kepsek_read on public.teacher_journals for select
      using (exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and p.role = 'kepala_sekolah'
      ));
  end if;
end $$;

-- Policy: guru own journals
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'teacher_journals'
      and policyname = 'teacher_journal_guru_own'
  ) then
    create policy teacher_journal_guru_own on public.teacher_journals for all
      using (teacher_id = auth.uid())
      with check (teacher_id = auth.uid());
  end if;
end $$;
end $$;

-- ----------------------------------------------------------------------------
-- TBL: audit_logs
-- Catatan: Log aktivitas untuk audit trail super_admin & kepala_sekolah.
-- File ini aman (additive) dan akan menampilkan empty state jika schema cache error.
-- ----------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references public.profiles(id) on delete set null,
  actor_role text not null check (actor_role in ('super_admin', 'kepala_sekolah', 'guru', 'siswa', 'wali_murid')),
  action text not null check (action in ('create', 'update', 'delete', 'approve', 'reject', 'login', 'logout', 'export', 'import', 'kenaikan_kelas', 'surat_baru', 'izin_disetujui', 'izin_ditolak', 'spp_dibayar', 'spp_dibatal')),
  entity text not null check (entity in ('siswa', 'guru', 'spp', 'izin', 'jurnal', 'surat', 'kelas', 'keuangan', 'user')),
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  ip_address inet,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_actor
  on public.audit_logs(actor_id, created_at desc);

create index if not exists idx_audit_action
  on public.audit_logs(action, created_at desc);

create index if not exists idx_audit_entity
  on public.audit_logs(entity, entity_id);

alter table public.audit_logs enable row level security;

-- Policy: super_admin full access
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'audit_logs'
      and policyname = 'audit_logs_super_admin_all'
  ) then
    create policy audit_logs_super_admin_all on public.audit_logs for all
      using (exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and p.role = 'super_admin'
      ));
  end if;
end $$;

-- Policy: kepala_sekolah baca semua
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'audit_logs'
      and policyname = 'audit_logs_kepsek_read'
  ) then
    create policy audit_logs_kepsek_read on public.audit_logs for select
      using (exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and p.role = 'kepala_sekolah'
      ));
  end if;
end $$;

-- Policy: siswa & wali baca log sendiri
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'audit_logs'
      and policyname = 'audit_logs_user_read'
  ) then
    create policy audit_logs_user_read on public.audit_logs for select
      using (
        actor_role in ('siswa', 'wali_murid')
        and actor_id = auth.uid()
      );
  end if;
end $$;