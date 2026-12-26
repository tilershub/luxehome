-- LUXEhome Business OS: living project records, structured QA, media archive,
-- finance allocations and the public-safe publication tables.
-- Additive only: no existing column is dropped, renamed or retyped.
-- Everything in business_os is private: no grants to anon/authenticated.

create table if not exists business_os.counters (prefix text primary key, n bigint not null);

-- ── Existing registers gain structured columns ────────────────────────────
alter table business_os.customers
  add column if not exists phone text, add column if not exists email text,
  add column if not exists source text,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

alter table business_os.projects
  add column if not exists public_project_id uuid unique references public.lx_projects(id) on delete set null,
  add column if not exists location text, add column if not exists scope text,
  add column if not exists stage text not null default 'customer_inquiry',
  add column if not exists start_date date, add column if not exists target_date date,
  add column if not exists private_terms text[] not null default '{}',
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();
alter table business_os.projects drop constraint if exists projects_stage_check;
alter table business_os.projects add constraint projects_stage_check check (stage in (
  'customer_inquiry','site_inspection','existing_condition_photos','measurements','layout_development','quotation',
  'client_approval','initial_payment','3d_design','material_selection','procurement','construction','daily_progress',
  'quality_inspections','technical_testing','final_cleaning','handover','warranty'));
comment on column business_os.projects.private_terms is 'Names that must never appear in published text (client, property, etc.)';

create table if not exists business_os.bathrooms (
  id text primary key, project_id text not null references business_os.projects(id),
  label text not null, status text not null default 'active', notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (project_id, label));

alter table business_os.work_items
  add column if not exists title text, add column if not exists owner text,
  add column if not exists priority text not null default 'normal',
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

alter table business_os.project_daily_updates
  add column if not exists bathroom_id text references business_os.bathrooms(id),
  add column if not exists personnel text, add column if not exists challenge text, add column if not exists solution text,
  add column if not exists next_step text, add column if not exists public_entry_id uuid,
  add column if not exists updated_at timestamptz not null default now();
create index if not exists daily_updates_project_date on business_os.project_daily_updates(project_id, visit_date);

alter table business_os.transactions
  add column if not exists occurred_on date, add column if not exists project_id text references business_os.projects(id),
  add column if not exists amount numeric(14,2), add column if not exists payment_method text,
  add column if not exists payment_stage text, add column if not exists from_account text, add column if not exists to_account text,
  add column if not exists obligation_id text, add column if not exists corrects_id text references business_os.transactions(id),
  add column if not exists voided_at timestamptz, add column if not exists void_reason text,
  add column if not exists created_at timestamptz not null default now(), add column if not exists created_by text;
create index if not exists transactions_occurred on business_os.transactions(occurred_on);
create index if not exists transactions_project on business_os.transactions(project_id);

alter table business_os.audit_log
  add column if not exists actor text, add column if not exists entity text, add column if not exists entity_id text;
create index if not exists audit_entity on business_os.audit_log(entity, entity_id);

-- ── New private registers ─────────────────────────────────────────────────
create table if not exists business_os.interactions (
  id text primary key, customer_id text references business_os.customers(id), project_id text references business_os.projects(id),
  kind text not null check (kind in ('inquiry','site_visit','call','message','meeting','follow_up','warranty_claim')),
  occurred_on date not null, summary text not null, website_enquiry_id uuid, details jsonb not null default '{}',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (customer_id is not null or project_id is not null));
create index if not exists interactions_customer on business_os.interactions(customer_id);
create index if not exists interactions_project on business_os.interactions(project_id);

create table if not exists business_os.measurements (
  id text primary key, project_id text references business_os.projects(id), customer_id text references business_os.customers(id),
  bathroom_id text references business_os.bathrooms(id), measured_on date not null, item text not null,
  length numeric check (length>0), width numeric check (width>0), height numeric check (height>0),
  unit text not null check (unit in ('mm','cm','m','in','ft')), confirmed boolean not null default false, notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (customer_id is not null or project_id is not null));
create index if not exists measurements_project on business_os.measurements(project_id);

create table if not exists business_os.inspections (
  id text primary key, project_id text not null references business_os.projects(id), bathroom_id text references business_os.bathrooms(id),
  test_type text not null check (test_type in ('plumbing_pressure','waterproofing_inspection','waterproofing_flood','drainage_slope',
    'electrical','tile_workmanship','fixture_installation','final_operational','handover')),
  status text not null default 'pending' check (status in ('pending','in_progress','passed','failed','corrective_action_required','not_applicable')),
  started_on date, completed_on date, method text, measured_values jsonb not null default '[]', duration_label text,
  acceptance_criteria text, result_summary text, responsible_person text, defects text, corrective_action text,
  retest_of text references business_os.inspections(id), approved_by text, approved_on date,
  public_summary text, publication_status text not null default 'private' check (publication_status in ('private','published','outdated')),
  public_test_id uuid, notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  -- A result needs evidence: starting a test can never be stored as passing it.
  constraint inspections_result_needs_evidence check (status not in ('passed','failed') or (completed_on is not null and result_summary is not null and responsible_person is not null)),
  constraint inspections_dates check (completed_on is null or started_on is null or completed_on >= started_on));
create index if not exists inspections_project on business_os.inspections(project_id, status);

create table if not exists business_os.media (
  id text primary key, project_id text references business_os.projects(id), bathroom_id text references business_os.bathrooms(id),
  customer_id text references business_os.customers(id), update_id text references business_os.project_daily_updates(id), inspection_id text references business_os.inspections(id),
  kind text not null default 'progress' check (kind in ('existing','before','progress','finished','layout','evidence')),
  caption text, public_caption text, taken_on date, stage text, sort_order int not null default 0, is_cover boolean not null default false,
  sha256 text not null unique, original_path text not null, original_name text, mime_type text, size_bytes bigint, width int, height int,
  derivatives jsonb not null default '{}', processing_status text not null default 'stored' check (processing_status in ('stored','ready','failed')), processing_error text,
  publication_status text not null default 'private' check (publication_status in ('private','published')),
  public_gallery_id uuid, public_paths jsonb not null default '{}', source text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index if not exists media_project on business_os.media(project_id, taken_on);
create index if not exists media_update on business_os.media(update_id);
create index if not exists media_inspection on business_os.media(inspection_id);

create table if not exists business_os.documents (
  id text primary key, project_id text references business_os.projects(id), customer_id text references business_os.customers(id),
  kind text not null check (kind in ('layout','quotation','variation','technical_report','handover','warranty','invoice','receipt','other')),
  title text not null, version int not null default 1, status text not null default 'draft' check (status in ('draft','approved','superseded')),
  sha256 text unique, storage_path text, drive_url text, mime_type text, size_bytes bigint, notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (storage_path is not null or drive_url is not null));
create unique index if not exists documents_version on business_os.documents(coalesce(project_id,''), coalesce(customer_id,''), kind, title, version);

create table if not exists business_os.quotations (
  id text primary key, customer_id text references business_os.customers(id), project_id text references business_os.projects(id),
  revision int not null default 1, revision_of text references business_os.quotations(id),
  work_type text not null default 'bathroom' check (work_type in ('bathroom','standalone')),
  title text not null, items jsonb not null default '[]', exclusions text[] not null default '{}',
  cost_total numeric(14,2) not null default 0, price_total numeric(14,2) not null default 0, discount_lkr numeric(14,2) not null default 0 check (discount_lkr>=0),
  net_price numeric(14,2) not null default 0, commission_lkr numeric(14,2) not null default 0, net_margin numeric, payment_schedule jsonb not null default '[]',
  status text not null default 'draft' check (status in ('draft','sent','approved','rejected','superseded')),
  sent_on date, decided_on date, decision_note text, valid_until date, notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (customer_id is not null or project_id is not null));

create table if not exists business_os.obligations (
  id text primary key, kind text not null check (kind in ('payable','receivable','commitment')),
  counterparty text not null, project_id text references business_os.projects(id), description text,
  amount numeric(14,2) not null check (amount>=0), settled numeric(14,2) not null default 0 check (settled>=0),
  due_date date, opening boolean not null default false, verified boolean not null default true, source_tx text references business_os.transactions(id), notes text,
  status text not null default 'open' check (status in ('open','settled','cancelled')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), check (settled<=amount));
create index if not exists obligations_open on business_os.obligations(kind) where status='open';
do $$ begin alter table business_os.transactions add constraint transactions_obligation_fk foreign key (obligation_id) references business_os.obligations(id); exception when duplicate_object then null; end $$;

-- Planned allocation of each client receipt, kept apart from real transfers.
create table if not exists business_os.allocations (
  id text primary key, transaction_id text not null references business_os.transactions(id),
  account text not null check (account in ('project','operational','savings')), percent numeric not null,
  planned_amount numeric(14,2) not null check (planned_amount>=0), transferred_amount numeric(14,2) not null default 0 check (transferred_amount>=0 and transferred_amount<=planned_amount),
  transferred_on date, notes text, voided boolean not null default false, updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(), unique (transaction_id, account));

create table if not exists business_os.purchases (
  id text primary key, project_id text references business_os.projects(id), supplier text, item text not null, quantity numeric, unit text,
  amount numeric(14,2) check (amount>=0), status text not null default 'required' check (status in ('required','ordered','delivered','cancelled')),
  on_credit boolean not null default false, needed_by date, ordered_on date, delivered_on date,
  transaction_id text references business_os.transactions(id), obligation_id text references business_os.obligations(id), notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index if not exists purchases_project on business_os.purchases(project_id);

create table if not exists business_os.people (
  id text primary key, name text not null, relationship text not null default 'contractor' check (relationship in ('employee','contractor','supplier_labour','founder')),
  role text, phone text, daily_rate numeric(12,2) check (daily_rate>=0), monthly_salary numeric(12,2) check (monthly_salary>=0), active boolean not null default true, notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create unique index if not exists people_name on business_os.people(lower(name));

create table if not exists business_os.assignments (
  id text primary key, person_id text not null references business_os.people(id), project_id text not null references business_os.projects(id),
  role text, contract_value numeric(14,2) check (contract_value>=0), start_date date, end_date date, status text not null default 'active' check (status in ('active','completed','cancelled')), notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index if not exists assignments_project on business_os.assignments(project_id);

create table if not exists business_os.warranties (
  id text primary key, project_id text not null references business_os.projects(id), cover text not null, period_label text not null,
  starts_on date, ends_on date, terms text, status text not null default 'draft' check (status in ('draft','active','claimed','expired')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());

create table if not exists business_os.idempotency_keys (
  key text primary key, tool text not null, args_hash text not null, response jsonb not null, created_at timestamptz not null default now());

create table if not exists business_os.upload_tickets (
  token_hash text primary key, defaults jsonb not null default '{}', purpose text not null default 'photo' check (purpose in ('photo','document')),
  expires_at timestamptz not null, uses int not null default 0, max_uses int not null default 30, created_by text, created_at timestamptz not null default now());

create table if not exists business_os.oauth_grants (
  id uuid primary key default gen_random_uuid(), client_id text not null, actor text not null, resource text not null, scope text not null,
  redirect_uri text not null, code_hash text unique, code_challenge text, code_expires_at timestamptz, code_used_at timestamptz,
  access_hash text unique, access_expires_at timestamptz, refresh_hash text unique, previous_refresh_hash text, refresh_expires_at timestamptz,
  revoked_at timestamptz, last_used_at timestamptz, created_at timestamptz not null default now());
create index if not exists oauth_prev_refresh on business_os.oauth_grants(previous_refresh_hash);

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname='business_os' loop
    execute format('alter table business_os.%I enable row level security', t);
    execute format('revoke all on business_os.%I from public, anon, authenticated', t);
  end loop;
end $$;
revoke all on schema business_os from public, anon, authenticated;

-- The audit trail is append-only.
create or replace function business_os.audit_is_append_only() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'The audit log is append-only.'; end $$;
drop trigger if exists audit_append_only on business_os.audit_log;
create trigger audit_append_only before update or delete on business_os.audit_log for each row execute function business_os.audit_is_append_only();

-- ── Public, customer-safe projections ─────────────────────────────────────
alter table public.lx_projects
  add column if not exists updated_at timestamptz not null default now(), add column if not exists dimensions_label text,
  add column if not exists scope_items text[] not null default '{}', add column if not exists exclusions text[] not null default '{}',
  add column if not exists challenges jsonb not null default '[]', add column if not exists warranty_items jsonb not null default '[]',
  add column if not exists layout jsonb, add column if not exists seo_description text;
alter table public.lx_project_journey
  add column if not exists source_ref text unique, add column if not exists entry_date date, add column if not exists bathroom_label text;
alter table public.lx_project_gallery
  add column if not exists source_ref text unique, add column if not exists caption text, add column if not exists kind text not null default 'finished',
  add column if not exists stage text, add column if not exists taken_on date, add column if not exists bathroom_label text,
  add column if not exists width int, add column if not exists height int, add column if not exists variants jsonb not null default '{}';
do $$ begin alter table public.lx_project_gallery add constraint lx_gallery_kind check (kind in ('existing','before','progress','finished','layout','evidence')); exception when duplicate_object then null; end $$;
create index if not exists lx_project_journey_project on public.lx_project_journey(project_id);
create index if not exists lx_project_gallery_project on public.lx_project_gallery(project_id);

create table if not exists public.lx_project_tests (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.lx_projects(id) on delete cascade, source_ref text unique,
  test_type text not null, status text not null check (status in ('pending','in_progress','passed','failed','corrective_action_required','not_applicable')),
  bathroom_label text, started_on date, completed_on date, method text, measured_label text, duration_label text, acceptance_criteria text,
  summary text, sort_order int not null default 0, updated_at timestamptz not null default now());
create index if not exists lx_project_tests_project on public.lx_project_tests(project_id);
alter table public.lx_project_tests enable row level security;
grant select on public.lx_project_tests to anon, authenticated;
grant insert, update, delete on public.lx_project_tests to authenticated;
grant all on public.lx_project_tests to service_role;
drop policy if exists "tests public read" on public.lx_project_tests;
create policy "tests public read" on public.lx_project_tests for select to anon, authenticated using (exists (select 1 from public.lx_projects p where p.id=project_id and p.published and p.project_status<>'proposed'));
drop policy if exists "tests cms admin" on public.lx_project_tests;
create policy "tests cms admin" on public.lx_project_tests for all to authenticated using ((select private.lx_is_admin())) with check ((select private.lx_is_admin()));

create or replace function public.lx_touch_updated_at() returns trigger language plpgsql set search_path='' as $$ begin new.updated_at=now(); return new; end $$;
drop trigger if exists lx_projects_touch on public.lx_projects;
create trigger lx_projects_touch before update on public.lx_projects for each row execute function public.lx_touch_updated_at();

-- Least privilege: RLS already blocks anonymous writes; remove the grants too.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
revoke insert, update, delete on public.lx_projects, public.lx_project_gallery, public.lx_project_journey, public.lx_project_specifications, public.lx_project_crew, public.lx_project_tests from anon;

insert into storage.buckets(id,name,public,file_size_limit) values ('bos-private','bos-private',false,26214400) on conflict (id) do update set public=false;
