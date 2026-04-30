create extension if not exists "pgcrypto";
create extension if not exists "pg_trgm";

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  username text not null unique,
  display_name text not null,
  email text not null unique,
  email_verified_at timestamptz,
  password_hash text not null,
  session_version integer not null default 0,
  is_private boolean not null default false,
  allow_messages boolean not null default true,
  bio text,
  location text,
  avatar_color text,
  avatar_initials text,
  banner_url text,
  role text not null default 'user',
  moderation_status text not null default 'active',
  suspended_at timestamptz,
  suspended_by uuid references users(id) on delete set null,
  suspension_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz,
  constraint users_role_check check (role in ('user', 'moderator', 'editor', 'admin', 'owner')),
  constraint users_moderation_status_check check (moderation_status in ('active', 'limited', 'suspended'))
);

create table if not exists oauth_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  provider text not null,
  provider_account_id text not null,
  created_at timestamptz not null default now(),
  unique (provider, provider_account_id)
);

create table if not exists communities (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  banner_url text,
  visibility text not null,
  owner_user_id uuid not null references users(id) on delete cascade,
  members_count integer not null default 0,
  posts_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz,
  constraint communities_visibility_check check (visibility in ('public', 'restricted', 'private'))
);

create table if not exists community_memberships (
  community_id uuid not null references communities(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  status text not null,
  role text not null default 'member',
  created_at timestamptz not null default now(),
  updated_at timestamptz,
  primary key (community_id, user_id),
  constraint community_memberships_status_check check (status in ('pending', 'accepted')),
  constraint community_memberships_role_check check (role in ('owner', 'moderator', 'member'))
);

create table if not exists posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  content text not null default '',
  image_url text,
  quoted_post_id uuid references posts(id) on delete set null,
  is_repost boolean not null default false,
  original_post_id uuid references posts(id) on delete set null,
  community_id uuid references communities(id) on delete cascade,
  moderation_status text not null default 'visible',
  hidden_at timestamptz,
  hidden_by uuid references users(id) on delete set null,
  hidden_reason text,
  is_sensitive boolean not null default false,
  created_at timestamptz not null default now(),
  constraint posts_moderation_status_check check (moderation_status in ('visible', 'hidden', 'deleted'))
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
  status text not null default 'accepted',
  created_at timestamptz not null default now(),
  unique (follower_id, following_id),
  check (follower_id <> following_id),
  constraint follows_status_check check (status in ('accepted', 'pending'))
);

create table if not exists post_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  post_id uuid not null references posts(id) on delete cascade,
  status text not null default 'open',
  moderator_id uuid references users(id) on delete set null,
  moderator_note text,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, post_id),
  constraint post_reports_status_check check (status in ('open', 'reviewing', 'resolved', 'rejected'))
);

create table if not exists comment_likes (
  user_id uuid not null references users(id) on delete cascade,
  comment_id uuid not null references comments(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, comment_id)
);

create table if not exists comment_reports (
  user_id uuid not null references users(id) on delete cascade,
  comment_id uuid not null references comments(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  status text not null default 'open',
  moderator_id uuid references users(id) on delete set null,
  moderator_note text,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, comment_id),
  constraint comment_reports_status_check check (status in ('open', 'reviewing', 'resolved', 'rejected'))
);

create table if not exists post_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  post_id uuid not null references posts(id) on delete cascade,
  event_type text not null,
  value double precision,
  created_at timestamptz not null default now()
);

create table if not exists security_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id) on delete set null,
  event_type text not null,
  ip_address text,
  user_agent text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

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

create table if not exists email_verification_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  email text not null,
  code_hash text not null,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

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
  constraint account_security_verifications_type_check check (verification_type in ('email_change', 'password_change'))
);

create table if not exists background_jobs (
  id uuid primary key default gen_random_uuid(),
  job_type text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending',
  attempts integer not null default 0,
  max_attempts integer not null default 5,
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint background_jobs_status_check check (status in ('pending', 'processing', 'failed'))
);

create index if not exists posts_user_id_idx on posts(user_id);
create index if not exists posts_created_at_idx on posts(created_at desc);
create index if not exists posts_user_id_created_at_idx on posts(user_id, created_at desc);
create index if not exists posts_community_id_created_at_id_idx on posts(community_id, created_at desc, id desc);
create index if not exists posts_global_created_at_id_idx on posts(created_at desc, id desc) where community_id is null;
create index if not exists posts_moderation_status_created_idx on posts(moderation_status, created_at desc);
create index if not exists posts_is_sensitive_idx on posts(is_sensitive);
create index if not exists comments_post_id_idx on comments(post_id);
create index if not exists comment_likes_comment_id_idx on comment_likes(comment_id);
create index if not exists comment_reports_comment_id_idx on comment_reports(comment_id);
create index if not exists comment_reports_id_idx on comment_reports(id);
create index if not exists comment_reports_status_created_idx on comment_reports(status, created_at desc);
create index if not exists likes_post_id_idx on likes(post_id);
create index if not exists bookmarks_post_id_idx on bookmarks(post_id);
create index if not exists reposts_post_id_idx on reposts(post_id);
create index if not exists communities_created_at_id_idx on communities(created_at desc, id desc);
create index if not exists communities_owner_user_id_created_at_idx on communities(owner_user_id, created_at desc, id desc);
create index if not exists communities_visibility_created_at_idx on communities(visibility, created_at desc, id desc);
create index if not exists communities_name_lower_trgm_idx on communities using gin (lower(name) gin_trgm_ops);
create index if not exists communities_description_lower_trgm_idx on communities using gin (lower(description) gin_trgm_ops);
create index if not exists community_memberships_user_status_created_idx on community_memberships(user_id, status, created_at desc);
create index if not exists community_memberships_community_status_created_idx on community_memberships(community_id, status, created_at desc);
create index if not exists community_memberships_community_role_status_idx on community_memberships(community_id, role, status);
create index if not exists comments_user_id_created_at_post_id_idx on comments(user_id, created_at desc, post_id);
create index if not exists likes_user_id_created_at_post_id_idx on likes(user_id, created_at desc, post_id);
create index if not exists bookmarks_user_id_created_at_post_id_idx on bookmarks(user_id, created_at desc, post_id);
create index if not exists reposts_user_id_created_at_post_id_idx on reposts(user_id, created_at desc, post_id);
create index if not exists follows_follower_id_idx on follows(follower_id);
create index if not exists follows_follower_status_created_idx on follows(follower_id, status, created_at desc);
create index if not exists follows_following_status_created_idx on follows(following_id, status, created_at desc);
create index if not exists oauth_accounts_user_id_idx on oauth_accounts(user_id);
create index if not exists users_email_lower_idx on users(lower(email));
create index if not exists users_username_lower_idx on users(lower(username));
create index if not exists users_is_private_idx on users(is_private);
create index if not exists users_role_idx on users(role);
create index if not exists users_moderation_status_idx on users(moderation_status);
create index if not exists users_username_lower_trgm_idx on users using gin (lower(username) gin_trgm_ops);
create index if not exists users_display_name_lower_trgm_idx on users using gin (lower(display_name) gin_trgm_ops);
create index if not exists posts_content_search_tsv_idx on posts using gin (to_tsvector('simple', coalesce(content, ''))) where is_repost = false;
create index if not exists posts_content_lower_trgm_idx on posts using gin (lower(content) gin_trgm_ops) where is_repost = false;
create index if not exists post_tags_tag_prefix_idx on post_tags (tag text_pattern_ops);
create index if not exists post_events_user_id_post_id_idx on post_events(user_id, post_id);
create index if not exists post_events_user_event_post_id_idx on post_events(user_id, event_type, post_id);
create index if not exists post_events_post_id_idx on post_events(post_id);
create index if not exists post_events_event_type_idx on post_events(event_type);
create index if not exists post_events_created_at_idx on post_events(created_at desc);
create index if not exists post_events_user_id_created_at_idx on post_events(user_id, created_at desc);
create index if not exists post_reports_post_id_idx on post_reports(post_id);
create index if not exists post_reports_status_created_idx on post_reports(status, created_at desc);
create index if not exists admin_audit_logs_created_idx on admin_audit_logs(created_at desc);
create index if not exists admin_audit_logs_admin_created_idx on admin_audit_logs(admin_user_id, created_at desc);
create index if not exists admin_audit_logs_entity_idx on admin_audit_logs(entity_type, entity_id, created_at desc);
create index if not exists security_events_user_created_idx on security_events(user_id, created_at desc);
create index if not exists security_events_type_created_idx on security_events(event_type, created_at desc);
create index if not exists users_email_verified_at_idx on users(email_verified_at);
create index if not exists email_verification_codes_user_created_idx on email_verification_codes(user_id, created_at desc);
create index if not exists email_verification_codes_email_created_idx on email_verification_codes(lower(email), created_at desc);
create index if not exists email_verification_codes_active_idx on email_verification_codes(user_id, consumed_at, expires_at desc);
create index if not exists account_security_verifications_active_idx on account_security_verifications(user_id, verification_type, consumed_at, expires_at desc);
create index if not exists account_security_verifications_user_created_idx on account_security_verifications(user_id, created_at desc);
create index if not exists background_jobs_pending_idx on background_jobs(status, available_at, created_at);
create index if not exists background_jobs_job_type_idx on background_jobs(job_type, status, available_at);
