create extension if not exists "pgcrypto";

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  username text not null unique,
  display_name text not null,
  email text not null unique,
  password_hash text not null,
  bio text,
  location text,
  avatar_color text,
  avatar_initials text,
  banner_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz
);

create table if not exists oauth_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  provider text not null,
  provider_account_id text not null,
  created_at timestamptz not null default now(),
  unique (provider, provider_account_id)
);

create table if not exists posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  content text not null default '',
  image_url text,
  quoted_post_id uuid references posts(id) on delete set null,
  is_repost boolean not null default false,
  original_post_id uuid references posts(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists comments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  post_id uuid not null references posts(id) on delete cascade,
  content text not null,
  created_at timestamptz not null default now()
);

create table if not exists likes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  post_id uuid not null references posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, post_id)
);

create table if not exists reposts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  post_id uuid not null references posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, post_id)
);

create table if not exists bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  post_id uuid not null references posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, post_id)
);

create table if not exists follows (
  id uuid primary key default gen_random_uuid(),
  follower_id uuid not null references users(id) on delete cascade,
  following_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (follower_id, following_id),
  check (follower_id <> following_id)
);

create table if not exists post_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  post_id uuid not null references posts(id) on delete cascade,
  event_type text not null,
  value double precision,
  created_at timestamptz not null default now()
);

create index if not exists posts_user_id_idx on posts(user_id);
create index if not exists posts_created_at_idx on posts(created_at desc);
create index if not exists posts_user_id_created_at_idx on posts(user_id, created_at desc);
create index if not exists comments_post_id_idx on comments(post_id);
create index if not exists likes_post_id_idx on likes(post_id);
create index if not exists bookmarks_post_id_idx on bookmarks(post_id);
create index if not exists reposts_post_id_idx on reposts(post_id);
create index if not exists comments_user_id_created_at_post_id_idx on comments(user_id, created_at desc, post_id);
create index if not exists likes_user_id_created_at_post_id_idx on likes(user_id, created_at desc, post_id);
create index if not exists bookmarks_user_id_created_at_post_id_idx on bookmarks(user_id, created_at desc, post_id);
create index if not exists reposts_user_id_created_at_post_id_idx on reposts(user_id, created_at desc, post_id);
create index if not exists follows_follower_id_idx on follows(follower_id);
create index if not exists oauth_accounts_user_id_idx on oauth_accounts(user_id);
create index if not exists post_events_user_id_post_id_idx on post_events(user_id, post_id);
create index if not exists post_events_post_id_idx on post_events(post_id);
create index if not exists post_events_event_type_idx on post_events(event_type);
create index if not exists post_events_created_at_idx on post_events(created_at desc);
create index if not exists post_events_user_id_created_at_idx on post_events(user_id, created_at desc);
