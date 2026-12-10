-- ============================================================================
-- EduCore SIM — Phase 10 Additive Migration (2026-12-14)
-- Modul 7: Advanced Gamification 2.0 (badges, student_badges, quests, student_quests, point_transactions)
-- Modul 8: Student Wellbeing Tracker (wellbeing_checkins + aggregate RPC)
-- Aturan: Additive ONLY. Tidak mengubah/menghapus tabel lama.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- MODUL 7 — Advanced Gamification 2.0
-- ----------------------------------------------------------------------------
create table if not exists public.badges (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  icon text,
  criteria jsonb not null,
  points int not null default 10,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.badges enable row level security;

create table if not exists public.student_badges (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  badge_id uuid not null references public.badges(id) on delete cascade,
  awarded_at timestamptz not null default now(),
  unique (student_id, badge_id)
);

create index if not exists idx_student_badges_student
  on public.student_badges(student_id, awarded_at desc);

alter table public.student_badges enable row level security;

create table if not exists public.quests (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  criteria jsonb not null,
  reward_points int not null default 20,
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.quests enable row level security;

create table if not exists public.student_quests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  quest_id uuid not null references public.quests(id) on delete cascade,
  progress int not null default 0,
  completed_at timestamptz,
  unique (student_id, quest_id)
);

alter table public.student_quests enable row level security;

create table if not exists public.point_transactions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  delta int not null,
  reason text not null,
  reference_type text,
  reference_id uuid,
  created_at timestamptz not null default now()
);

create index if not exists idx_point_tx_student
  on public.point_transactions(student_id, created_at desc);

alter table public.point_transactions enable row level security;

do $$
begin
  -- badges: authenticated read, super_admin write
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'badges' and policyname = 'badges_auth_read'
  ) then
    create policy badges_auth_read on public.badges for select using (auth.role() = 'authenticated');
  end if;
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'badges' and policyname = 'badges_super_admin_all'
  ) then
    create policy badges_super_admin_all on public.badges for all
      using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin'))
      with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin'));
  end if;

  -- student_badges: authenticated read (for school leaderboard), super_admin write
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'student_badges' and policyname = 'student_badges_auth_read'
  ) then
    create policy student_badges_auth_read on public.student_badges for select using (auth.role() = 'authenticated');
  end if;
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'student_badges' and policyname = 'student_badges_super_admin_all'
  ) then
    create policy student_badges_super_admin_all on public.student_badges for all
      using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin'))
      with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin'));
  end if;

  -- quests: authenticated read, super_admin write
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'quests' and policyname = 'quests_auth_read'
  ) then
    create policy quests_auth_read on public.quests for select using (auth.role() = 'authenticated');
  end if;
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'quests' and policyname = 'quests_super_admin_all'
  ) then
    create policy quests_super_admin_all on public.quests for all
      using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin'))
      with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin'));
  end if;

  -- student_quests: own student, guardian of child, or staff read; super_admin write
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'student_quests' and policyname = 'student_quests_scoped_read'
  ) then
    create policy student_quests_scoped_read on public.student_quests for select
      using (
        exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('super_admin', 'kepala_sekolah', 'guru', 'guru_bk'))
        or student_id in (select s.id from public.students s where s.profile_id = auth.uid() or s.guardian_id = auth.uid())
      );
  end if;
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'student_quests' and policyname = 'student_quests_super_admin_all'
  ) then
    create policy student_quests_super_admin_all on public.student_quests for all
      using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin'))
      with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin'));
  end if;

  -- point_transactions: authenticated read (supports leaderboard totals without exposing private data), super_admin write
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'point_transactions' and policyname = 'point_tx_scoped_read'
  ) then
    create policy point_tx_scoped_read on public.point_transactions for select
      using (
        exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('super_admin', 'kepala_sekolah', 'guru', 'guru_bk'))
        or student_id in (select s.id from public.students s where s.profile_id = auth.uid() or s.guardian_id = auth.uid())
      );
  end if;
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'point_transactions' and policyname = 'point_tx_super_admin_all'
  ) then
    create policy point_tx_super_admin_all on public.point_transactions for all
      using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin'))
      with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin'));
  end if;
end $$;

-- Seed default badges & quests if empty (idempotent)
insert into public.badges (name, description, icon, criteria, points)
select v.name, v.description, v.icon, v.criteria::jsonb, v.points
from (
  values
    ('Disiplin Hadir 100%', 'Mencapai rasio kehadiran hadir 100% pada periode berjalan.', 'ShieldCheck', '{"type":"attendance_pct","threshold":100,"period":"month"}', 30),
    ('Bintang Akademik', 'Meraih rata-rata nilai rapor >= 85 di seluruh mata pelajaran.', 'Award', '{"type":"avg_grade","threshold":85,"period":"semester"}', 40),
    ('Kutu Buku Perpustakaan', 'Menyelesaikan peminjaman minimal 2 buku perpustakaan sekolah.', 'BookOpen', '{"type":"books_read","threshold":2,"period":"semester"}', 25),
    ('Penakluk Ujian CBT', 'Menyelesaikan minimal 1 ujian CBT online hingga submit.', 'Zap', '{"type":"cbt_completed","threshold":1,"period":"semester"}', 20),
    ('Siswa Teladan Berprestasi', 'Memiliki minimal 1 catatan prestasi resmi sekolah.', 'Trophy', '{"type":"prestasi_count","threshold":1,"period":"semester"}', 50)
) as v(name, description, icon, criteria, points)
where not exists (select 1 from public.badges);

insert into public.quests (name, description, criteria, reward_points)
select q.name, q.description, q.criteria::jsonb, q.reward_points
from (
  values
    ('Pejuang Tugas Aktif', 'Kumpulkan minimal 2 tugas kelas tepat waktu.', '{"type":"submit_assignments","count":2,"period":"week"}', 25),
    ('Selesaikan Ujian CBT', 'Kerjakan dan selesaikan 1 sesi ujian CBT.', '{"type":"cbt_completed","count":1,"period":"week"}', 30),
    ('Misi Literasi Sekolah', 'Pinjam minimal 1 buku dari perpustakaan digital.', '{"type":"books_read","count":1,"period":"month"}', 20),
    ('Kehadiran Konsisten', 'Jaga kehadiran minimal 90% selama minggu berjalan.', '{"type":"attendance_pct","count":90,"period":"week"}', 35)
) as q(name, description, criteria, reward_points)
where not exists (select 1 from public.quests);

-- ----------------------------------------------------------------------------
-- MODUL 8 — Student Wellbeing Tracker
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

do $$
begin
  -- Siswa: kelola check-in miliknya sendiri
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'wellbeing_checkins' and policyname = 'wellbeing_siswa_own_all'
  ) then
    create policy wellbeing_siswa_own_all on public.wellbeing_checkins for all
      using (
        student_id in (select s.id from public.students s where s.profile_id = auth.uid())
      )
      with check (
        student_id in (select s.id from public.students s where s.profile_id = auth.uid())
      );
  end if;

  -- Guru BK: hanya baca entri yang siswa pilih untuk dibagikan (is_private = false)
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'wellbeing_checkins' and policyname = 'wellbeing_bk_shared_read'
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

  -- Wali Murid: hanya baca check-in anaknya yang is_private = false
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'wellbeing_checkins' and policyname = 'wellbeing_wali_shared_read'
  ) then
    create policy wellbeing_wali_shared_read on public.wellbeing_checkins for select
      using (
        is_private = false
        and student_id in (select s.id from public.students s where s.guardian_id = auth.uid())
      );
  end if;
  -- Catatan: super_admin & kepala_sekolah tidak diberi akses baris mentah; hanya lewat RPC agregat get_wellbeing_aggregates()
end $$;

-- Aggregate-only RPC untuk Guru BK, Kepala Sekolah, & Super Admin (tanpa identitas siswa / catatan pribadi)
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
