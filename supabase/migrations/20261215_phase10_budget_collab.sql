-- ============================================================================
-- EduCore SIM — Phase 10 Additive Migration Part 2 (2026-12-15)
-- Modul 9: Budget & Expense Management (budget_categories, budgets, expenses)
-- Modul 10: Real-Time Collaborative Documents (collab_documents, collab_presence)
-- Aturan: Additive ONLY. Tidak mengubah/menghapus tabel lama.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- MODUL 9 — Budget & Expense Management
-- ----------------------------------------------------------------------------
create table if not exists public.budget_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  parent_id uuid references public.budget_categories(id),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.budget_categories enable row level security;

create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.budget_categories(id),
  fiscal_year text not null,
  period_month smallint check (period_month between 1 and 12),
  planned_amount numeric(14,2) not null check (planned_amount >= 0),
  notes text,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (category_id, fiscal_year, period_month)
);

create unique index if not exists idx_budgets_annual_unique
  on public.budgets(category_id, fiscal_year)
  where period_month is null;

alter table public.budgets enable row level security;

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.budget_categories(id),
  fiscal_year text not null,
  expense_date date not null,
  amount numeric(14,2) not null check (amount > 0),
  description text not null,
  vendor text,
  receipt_key text,
  transfer_proof_key text,
  procurement_request_id uuid,
  status text not null default 'pending' check (status in ('pending','approved','rejected','paid')),
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  rejection_reason text,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create index if not exists idx_expenses_category_year
  on public.expenses(category_id, fiscal_year, expense_date desc);

alter table public.expenses enable row level security;

do $$
begin
  -- budget_categories: super_admin & kepala_sekolah read; super_admin write
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'budget_categories' and policyname = 'budget_categories_exec_read'
  ) then
    create policy budget_categories_exec_read on public.budget_categories for select
      using (exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and p.role in ('super_admin', 'kepala_sekolah')
      ));
  end if;
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'budget_categories' and policyname = 'budget_categories_super_admin_all'
  ) then
    create policy budget_categories_super_admin_all on public.budget_categories for all
      using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin'))
      with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin'));
  end if;

  -- budgets: super_admin & kepala_sekolah read; super_admin write
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'budgets' and policyname = 'budgets_exec_read'
  ) then
    create policy budgets_exec_read on public.budgets for select
      using (exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and p.role in ('super_admin', 'kepala_sekolah')
      ));
  end if;
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'budgets' and policyname = 'budgets_super_admin_all'
  ) then
    create policy budgets_super_admin_all on public.budgets for all
      using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin'))
      with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin'));
  end if;

  -- expenses: super_admin & kepala_sekolah read; super_admin manage; kepala_sekolah approve/reject
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'expenses' and policyname = 'expenses_exec_read'
  ) then
    create policy expenses_exec_read on public.expenses for select
      using (exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and p.role in ('super_admin', 'kepala_sekolah')
      ));
  end if;
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'expenses' and policyname = 'expenses_super_admin_all'
  ) then
    create policy expenses_super_admin_all on public.expenses for all
      using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin'))
      with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin'));
  end if;
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'expenses' and policyname = 'expenses_kepsek_review'
  ) then
    create policy expenses_kepsek_review on public.expenses for update
      using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'kepala_sekolah'))
      with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'kepala_sekolah'));
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- MODUL 10 — Real-Time Collaborative Documents
-- ----------------------------------------------------------------------------
create table if not exists public.collab_documents (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  content_markdown text not null default '',
  doc_type text not null default 'note' check (doc_type in ('note','minutes','letter_draft','material_draft')),
  collaborators uuid[] not null default '{}',
  is_readonly boolean not null default false,
  last_edited_by uuid references public.profiles(id),
  created_by uuid not null references public.profiles(id),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.collab_documents enable row level security;

create table if not exists public.collab_presence (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.collab_documents(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  last_seen timestamptz not null default now(),
  unique (document_id, user_id)
);

create index if not exists idx_collab_presence_doc
  on public.collab_presence(document_id, last_seen desc);

alter table public.collab_presence enable row level security;

do $$
begin
  -- collab_documents: creator + collaborators read/write; super_admin read; staff only (no siswa/wali)
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'collab_documents' and policyname = 'collab_docs_read'
  ) then
    create policy collab_docs_read on public.collab_documents for select
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid()
            and p.role in ('super_admin', 'guru', 'guru_bk', 'kepala_sekolah')
            and (
              p.role = 'super_admin'
              or collab_documents.created_by = auth.uid()
              or auth.uid() = any(collab_documents.collaborators)
            )
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'collab_documents' and policyname = 'collab_docs_insert_staff'
  ) then
    create policy collab_docs_insert_staff on public.collab_documents for insert
      with check (
        created_by = auth.uid()
        and exists (
          select 1 from public.profiles p
          where p.id = auth.uid()
            and p.role in ('super_admin', 'guru', 'guru_bk', 'kepala_sekolah')
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'collab_documents' and policyname = 'collab_docs_update_shared'
  ) then
    create policy collab_docs_update_shared on public.collab_documents for update
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid()
            and p.role in ('super_admin', 'guru', 'guru_bk', 'kepala_sekolah')
        )
        and (
          created_by = auth.uid()
          or (not is_readonly and auth.uid() = any(collaborators))
        )
      )
      with check (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid()
            and p.role in ('super_admin', 'guru', 'guru_bk', 'kepala_sekolah')
        )
        and (
          created_by = auth.uid()
          or (not is_readonly and auth.uid() = any(collaborators))
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'collab_documents' and policyname = 'collab_docs_delete_owner'
  ) then
    create policy collab_docs_delete_owner on public.collab_documents for delete
      using (
        created_by = auth.uid()
        or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin')
      );
  end if;

  -- collab_presence: visible & writable by document creator/collaborators/super_admin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'collab_presence' and policyname = 'collab_presence_read'
  ) then
    create policy collab_presence_read on public.collab_presence for select
      using (
        exists (
          select 1 from public.collab_documents d
          where d.id = collab_presence.document_id
            and (
              d.created_by = auth.uid()
              or auth.uid() = any(d.collaborators)
              or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin')
            )
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'collab_presence' and policyname = 'collab_presence_write_self'
  ) then
    create policy collab_presence_write_self on public.collab_presence for all
      using (user_id = auth.uid())
      with check (user_id = auth.uid());
  end if;
end $$;

-- Seed idempotent default budget categories
insert into public.budget_categories (id, name, parent_id, is_active) values
  ('bc001111-1111-4111-8111-111111111101', 'Operasional Sekolah', null, true),
  ('bc001111-1111-4111-8111-111111111102', 'Sarana & Prasarana', null, true),
  ('bc001111-1111-4111-8111-111111111103', 'Pengembangan Akademik & TIK', null, true),
  ('bc001111-1111-4111-8111-111111111104', 'Kesiswaan & Ekstrakurikuler', null, true),
  ('bc001111-1111-4111-8111-111111111105', 'ATK & Utilitas Harian', 'bc001111-1111-4111-8111-111111111101', true),
  ('bc001111-1111-4111-8111-111111111106', 'Pemeliharaan Lab & Komputer', 'bc001111-1111-4111-8111-111111111102', true)
on conflict (id) do nothing;
