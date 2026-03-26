create extension if not exists "pg_trgm";

create index if not exists users_username_lower_trgm_idx
  on users using gin (lower(username) gin_trgm_ops);

create index if not exists users_display_name_lower_trgm_idx
  on users using gin (lower(display_name) gin_trgm_ops);

create index if not exists posts_content_search_tsv_idx
  on posts using gin (to_tsvector('simple', coalesce(content, '')))
  where is_repost = false;

create index if not exists posts_content_lower_trgm_idx
  on posts using gin (lower(content) gin_trgm_ops)
  where is_repost = false;

create index if not exists post_tags_tag_prefix_idx
  on post_tags (tag text_pattern_ops);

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

create index if not exists background_jobs_pending_idx
  on background_jobs (status, available_at, created_at);

create index if not exists background_jobs_job_type_idx
  on background_jobs (job_type, status, available_at);
