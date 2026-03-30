alter table users
  add column if not exists avatar_url text;

create table if not exists notification_settings (
  user_id uuid primary key references users(id) on delete cascade,
  mode text not null default 'all' check (mode in ('off', 'enabled', 'all', 'selected')),
  updated_at timestamptz not null default now()
);

create table if not exists notification_watchlist (
  user_id uuid not null references users(id) on delete cascade,
  target_user_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, target_user_id),
  check (user_id <> target_user_id)
);

create index if not exists notification_watchlist_target_idx on notification_watchlist(target_user_id);

create table if not exists post_polls (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null unique references posts(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists post_poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references post_polls(id) on delete cascade,
  label text not null,
  position integer not null,
  created_at timestamptz not null default now(),
  unique (poll_id, position)
);

create index if not exists post_poll_options_poll_id_idx on post_poll_options(poll_id);

create table if not exists post_poll_votes (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references post_polls(id) on delete cascade,
  option_id uuid not null references post_poll_options(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (poll_id, user_id)
);

create index if not exists post_poll_votes_option_id_idx on post_poll_votes(option_id);
create index if not exists post_poll_votes_user_id_idx on post_poll_votes(user_id);
