-- ============================================================================
-- EduCore SIM — Phase 10 Additive Migration Part 3 (2026-12-16)
-- Modul 11: Predictive Alerts (risk_alerts)
-- Modul 12: Compliance & Data Governance (data_requests, retention_policies)
-- Modul 13: Teacher Certification & PD (certifications, professional_development)
-- Aturan: Additive ONLY. Tidak mengubah/menghapus tabel lama.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- MODUL 11 — Predictive Risk Alerts (Rule-Based)
-- ----------------------------------------------------------------------------
create table if not exists public.risk_alerts (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  risk_type text not null check (risk_type in ('attendance','academic','financial','wellbeing','discipline')),
  severity text not null check (severity in ('low','medium','high')),
  reason text not null,
  indicators jsonb not null,
  status text not null default 'open' check (status in ('open','acknowledged','resolved','dismissed')),
  assigned_to uuid references public.profiles(id),
  resolved_by uuid references public.profiles(id),
  resolved_at timestamptz,
  resolution_notes text,
  created_at timestamptz not null default now()
);

create index if not exists idx_risk_alerts_student
  on public.risk_alerts(student_id, created_at desc);

create index if not exists idx_risk_alerts_status
  on public.risk_alerts(status, severity, created_at desc);

alter table public.risk_alerts enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'risk_alerts' and policyname = 'risk_alerts_bk_all'
  ) then
    create policy risk_alerts_bk_all on public.risk_alerts for all
      using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'guru_bk'))
      with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'guru_bk'));
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'risk_alerts' and policyname = 'risk_alerts_exec_read'
  ) then
    create policy risk_alerts_exec_read on public.risk_alerts for select
      using (exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and p.role in ('super_admin', 'kepala_sekolah')
      ));
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'risk_alerts' and policyname = 'risk_alerts_kepsek_manage'
  ) then
    create policy risk_alerts_kepsek_manage on public.risk_alerts for update
      using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'kepala_sekolah'))
      with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'kepala_sekolah'));
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'risk_alerts' and policyname = 'risk_alerts_wali_read'
  ) then
    create policy risk_alerts_wali_read on public.risk_alerts for select
      using (exists (
        select 1 from public.students s
        where s.id = risk_alerts.student_id and s.guardian_id = auth.uid()
      ));
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'risk_alerts' and policyname = 'risk_alerts_siswa_read'
  ) then
    create policy risk_alerts_siswa_read on public.risk_alerts for select
      using (exists (
        select 1 from public.students s
        where s.id = risk_alerts.student_id and s.profile_id = auth.uid()
      ));
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- MODUL 12 — Compliance & Data Governance
-- ----------------------------------------------------------------------------
create table if not exists public.data_requests (
  id uuid primary key default gen_random_uuid(),
  request_type text not null check (request_type in ('access','delete','rectify','portability')),
  subject_type text not null check (subject_type in ('siswa','wali_murid','guru','guru_bk','staff')),
  subject_id uuid not null,
  requested_by uuid not null references public.profiles(id),
  reason text,
  status text not null default 'pending' check (status in ('pending','processing','fulfilled','rejected')),
  response_notes text,
  export_object_key text,
  fulfilled_at timestamptz,
  rejection_reason text,
  handled_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

alter table public.data_requests enable row level security;

create table if not exists public.retention_policies (
  id uuid primary key default gen_random_uuid(),
  table_name text not null unique,
  retention_days int not null check (retention_days > 0),
  action text not null check (action in ('delete','anonymize')),
  is_active boolean not null default true,
  last_run_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.retention_policies enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'data_requests' and policyname = 'data_requests_super_admin_all'
  ) then
    create policy data_requests_super_admin_all on public.data_requests for all
      using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin'))
      with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin'));
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'data_requests' and policyname = 'data_requests_kepsek_read'
  ) then
    create policy data_requests_kepsek_read on public.data_requests for select
      using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'kepala_sekolah'));
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'data_requests' and policyname = 'data_requests_requester_own'
  ) then
    create policy data_requests_requester_own on public.data_requests for select
      using (requested_by = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'data_requests' and policyname = 'data_requests_requester_insert'
  ) then
    create policy data_requests_requester_insert on public.data_requests for insert
      with check (requested_by = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'retention_policies' and policyname = 'retention_policies_super_admin_all'
  ) then
    create policy retention_policies_super_admin_all on public.retention_policies for all
      using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin'))
      with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin'));
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'retention_policies' and policyname = 'retention_policies_kepsek_read'
  ) then
    create policy retention_policies_kepsek_read on public.retention_policies for select
      using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'kepala_sekolah'));
  end if;
end $$;

insert into public.retention_policies (table_name, retention_days, action, is_active) values
  ('audit_logs', 365, 'delete', true),
  ('copilot_messages', 90, 'delete', true),
  ('notifications_read', 90, 'delete', true),
  ('live_quiz_answers', 365, 'delete', true),
  ('comments', 730, 'anonymize', true)
on conflict (table_name) do nothing;

-- ----------------------------------------------------------------------------
-- MODUL 13 — Teacher Certification & Professional Development
-- ----------------------------------------------------------------------------
create table if not exists public.certifications (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  issuer text not null,
  issued_date date not null,
  expires_at date,
  document_key text,
  status text not null default 'active' check (status in ('active','expired','revoked')),
  approval_status text not null default 'approved' check (approval_status in ('pending','approved','rejected')),
  created_at timestamptz not null default now()
);

create index if not exists idx_certifications_teacher
  on public.certifications(teacher_id, expires_at);

alter table public.certifications enable row level security;

create table if not exists public.professional_development (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  provider text,
  hours int,
  completed_at date,
  document_key text,
  notes text,
  approval_status text not null default 'approved' check (approval_status in ('pending','approved','rejected')),
  created_at timestamptz not null default now()
);

alter table public.professional_development enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'certifications' and policyname = 'certifications_super_admin_all'
  ) then
    create policy certifications_super_admin_all on public.certifications for all
      using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin'))
      with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin'));
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'certifications' and policyname = 'certifications_kepsek_read'
  ) then
    create policy certifications_kepsek_read on public.certifications for select
      using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'kepala_sekolah'));
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'certifications' and policyname = 'certifications_teacher_own_read'
  ) then
    create policy certifications_teacher_own_read on public.certifications for select
      using (teacher_id = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'certifications' and policyname = 'certifications_teacher_own_insert'
  ) then
    create policy certifications_teacher_own_insert on public.certifications for insert
      with check (teacher_id = auth.uid() and approval_status = 'pending');
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'professional_development' and policyname = 'pd_super_admin_all'
  ) then
    create policy pd_super_admin_all on public.professional_development for all
      using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin'))
      with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin'));
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'professional_development' and policyname = 'pd_kepsek_read'
  ) then
    create policy pd_kepsek_read on public.professional_development for select
      using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'kepala_sekolah'));
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'professional_development' and policyname = 'pd_teacher_own_read'
  ) then
    create policy pd_teacher_own_read on public.professional_development for select
      using (teacher_id = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'professional_development' and policyname = 'pd_teacher_own_insert'
  ) then
    create policy pd_teacher_own_insert on public.professional_development for insert
      with check (teacher_id = auth.uid() and approval_status = 'pending');
  end if;
end $$;
