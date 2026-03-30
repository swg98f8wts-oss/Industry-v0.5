alter table users
  add column if not exists is_private boolean not null default false,
  add column if not exists allow_messages boolean not null default true;

alter table follows
  add column if not exists status text not null default 'accepted';

alter table follows
  drop constraint if exists follows_status_check;

alter table follows
  add constraint follows_status_check
  check (status in ('accepted', 'pending'));

update follows
set status = 'accepted'
where status is null;

create index if not exists users_is_private_idx
  on users (is_private);

create index if not exists follows_follower_status_created_idx
  on follows (follower_id, status, created_at desc);

create index if not exists follows_following_status_created_idx
  on follows (following_id, status, created_at desc);

create table if not exists account_security_verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  verification_type text not null,
  target_email text,
  pending_password_hash text,
  code_hash text not null,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint account_security_verifications_type_check
    check (verification_type in ('email_change', 'password_change'))
);

create index if not exists account_security_verifications_active_idx
  on account_security_verifications (user_id, verification_type, consumed_at, expires_at desc);

create index if not exists account_security_verifications_user_created_idx
  on account_security_verifications (user_id, created_at desc);
