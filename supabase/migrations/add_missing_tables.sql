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