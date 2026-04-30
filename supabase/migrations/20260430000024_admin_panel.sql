alter table users
  add column if not exists role text not null default 'user',
  add column if not exists moderation_status text not null default 'active',
  add column if not exists suspended_at timestamptz,
  add column if not exists suspended_by uuid references users(id) on delete set null,
  add column if not exists suspension_reason text;

alter table users
  drop constraint if exists users_role_check;

alter table users
  add constraint users_role_check
  check (role in ('user', 'moderator', 'editor', 'admin', 'owner'));

alter table users
  drop constraint if exists users_moderation_status_check;

alter table users
  add constraint users_moderation_status_check
  check (moderation_status in ('active', 'limited', 'suspended'));

alter table posts
  add column if not exists moderation_status text not null default 'visible',
  add column if not exists hidden_at timestamptz,
  add column if not exists hidden_by uuid references users(id) on delete set null,
  add column if not exists hidden_reason text,
  add column if not exists is_sensitive boolean not null default false;

alter table posts
  drop constraint if exists posts_moderation_status_check;

alter table posts
  add constraint posts_moderation_status_check
  check (moderation_status in ('visible', 'hidden', 'deleted'));

alter table post_reports
  add column if not exists status text not null default 'open',
  add column if not exists moderator_id uuid references users(id) on delete set null,
  add column if not exists moderator_note text,
  add column if not exists resolved_at timestamptz;

alter table post_reports
  drop constraint if exists post_reports_status_check;

alter table post_reports
  add constraint post_reports_status_check
  check (status in ('open', 'reviewing', 'resolved', 'rejected'));

alter table comment_reports
  add column if not exists id uuid default gen_random_uuid(),
  add column if not exists status text not null default 'open',
  add column if not exists moderator_id uuid references users(id) on delete set null,
  add column if not exists moderator_note text,
  add column if not exists resolved_at timestamptz;

update comment_reports
set id = gen_random_uuid()
where id is null;

alter table comment_reports
  alter column id set not null;

alter table comment_reports
  drop constraint if exists comment_reports_status_check;

alter table comment_reports
  add constraint comment_reports_status_check
  check (status in ('open', 'reviewing', 'resolved', 'rejected'));

create table if not exists admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid references users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text not null,
  before_json jsonb,
  after_json jsonb,
  reason text,
  ip_address text,
  user_agent text,
  created_at timestamptz not null default now()
);

create index if not exists users_role_idx on users(role);
create index if not exists users_moderation_status_idx on users(moderation_status);
create index if not exists posts_moderation_status_created_idx on posts(moderation_status, created_at desc);
create index if not exists posts_is_sensitive_idx on posts(is_sensitive);
create index if not exists post_reports_status_created_idx on post_reports(status, created_at desc);
create index if not exists comment_reports_id_idx on comment_reports(id);
create index if not exists comment_reports_status_created_idx on comment_reports(status, created_at desc);
create index if not exists admin_audit_logs_created_idx on admin_audit_logs(created_at desc);
create index if not exists admin_audit_logs_admin_created_idx on admin_audit_logs(admin_user_id, created_at desc);
create index if not exists admin_audit_logs_entity_idx on admin_audit_logs(entity_type, entity_id, created_at desc);
