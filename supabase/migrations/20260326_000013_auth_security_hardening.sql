alter table users
  add column if not exists session_version integer not null default 0;

create index if not exists users_email_lower_idx
  on users (lower(email));

create index if not exists users_username_lower_idx
  on users (lower(username));

create table if not exists security_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id) on delete set null,
  event_type text not null,
  ip_address text,
  user_agent text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists security_events_user_created_idx
  on security_events (user_id, created_at desc);

create index if not exists security_events_type_created_idx
  on security_events (event_type, created_at desc);

alter table notifications
  drop constraint if exists notifications_check;

alter table notifications
  drop constraint if exists notifications_recipient_user_id_actor_user_id_check;

alter table notifications
  drop constraint if exists notifications_type_check;

alter table notifications
  add constraint notifications_type_check
  check (type in (
    'follow',
    'like',
    'comment',
    'mention',
    'security_email_changed',
    'security_password_changed'
  ));
