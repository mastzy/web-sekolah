-- ============================================================================
-- EduCore SIM — Phase 9 Part 2 Additive Migration (2026-12-12)
-- Modul 4B: Webhooks & Deliveries
-- Modul 5A: Backups & Backup Schedules
-- Modul 5B: Observability (ai_usage_log, app_runtime_meta, get_database_size_bytes)
-- Aturan: Additive ONLY. Tidak mengubah/menghapus tabel lama.
-- ============================================================================

-- ============================================================================
-- MODUL 4B — Webhooks & Webhook Deliveries
-- ============================================================================
create table if not exists public.webhooks (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  url text not null,
  secret text not null,
  events text[] not null default array[]::text[],
  is_active boolean not null default true,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

alter table public.webhooks enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'webhooks'
      and policyname = 'webhooks_super_admin_all'
  ) then
    create policy webhooks_super_admin_all
      on public.webhooks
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

create table if not exists public.webhook_deliveries (
  id bigint generated always as identity primary key,
  webhook_id uuid not null references public.webhooks(id) on delete cascade,
  event text not null,
  payload jsonb not null,
  delivery_status text not null default 'pending' check (delivery_status in ('pending','delivered','failed')),
  status_code int,
  response_body text,
  attempts int not null default 1,
  delivered_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_webhook_deliveries_webhook
  on public.webhook_deliveries(webhook_id, created_at desc);

alter table public.webhook_deliveries enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'webhook_deliveries'
      and policyname = 'webhook_deliveries_super_admin_all'
  ) then
    create policy webhook_deliveries_super_admin_all
      on public.webhook_deliveries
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
-- MODUL 5A — Automated Backups & Retention Metadata
-- ============================================================================
create table if not exists public.backups (
  id uuid primary key default gen_random_uuid(),
  filename text not null,
  size_bytes bigint not null default 0,
  tables jsonb not null default '[]'::jsonb,
  checksum text not null,
  encrypted boolean not null default false,
  storage_mode text not null default 'r2',
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists idx_backups_expires_at
  on public.backups(expires_at);

alter table public.backups enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'backups'
      and policyname = 'backups_super_admin_all'
  ) then
    create policy backups_super_admin_all
      on public.backups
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

create table if not exists public.backup_schedules (
  id int primary key default 1 check (id = 1),
  is_enabled boolean not null default false,
  cron_expression text not null default '0 2 * * *',
  retention_days int not null default 30,
  last_run_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.backup_schedules enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'backup_schedules'
      and policyname = 'backup_schedules_super_admin_all'
  ) then
    create policy backup_schedules_super_admin_all
      on public.backup_schedules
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

insert into public.backup_schedules (id, is_enabled, cron_expression, retention_days)
values (1, false, '0 2 * * *', 30)
on conflict (id) do nothing;

-- ============================================================================
-- MODUL 5B — Observability (AI Usage Log, Runtime Start, DB Size Helper)
-- ============================================================================
create table if not exists public.ai_usage_log (
  id bigint generated always as identity primary key,
  usage_date date not null,
  feature text not null,
  request_count int not null default 0,
  fallback_count int not null default 0,
  updated_at timestamptz not null default now(),
  unique (usage_date, feature)
);

alter table public.ai_usage_log enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'ai_usage_log'
      and policyname = 'ai_usage_log_super_admin_read'
  ) then
    create policy ai_usage_log_super_admin_read
      on public.ai_usage_log
      for select
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role = 'super_admin'
        )
      );
  end if;
end $$;

create table if not exists public.app_runtime_meta (
  id int primary key default 1 check (id = 1),
  started_at timestamptz not null default now()
);

alter table public.app_runtime_meta enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'app_runtime_meta'
      and policyname = 'app_runtime_meta_super_admin_read'
  ) then
    create policy app_runtime_meta_super_admin_read
      on public.app_runtime_meta
      for select
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role = 'super_admin'
        )
      );
  end if;
end $$;

insert into public.app_runtime_meta (id, started_at)
values (1, now())
on conflict (id) do nothing;

create or replace function public.get_database_size_bytes()
returns bigint
language sql
stable
security definer
as $$
  select pg_database_size(current_database())::bigint;
$$;

revoke all on function public.get_database_size_bytes() from public;
grant execute on function public.get_database_size_bytes() to service_role;
