create table if not exists post_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  post_id uuid not null references posts(id) on delete cascade,
  event_type text not null,
  value double precision,
  created_at timestamptz not null default now()
);

create index if not exists post_events_user_id_post_id_idx on post_events(user_id, post_id);
create index if not exists post_events_post_id_idx on post_events(post_id);
create index if not exists post_events_event_type_idx on post_events(event_type);
create index if not exists post_events_created_at_idx on post_events(created_at desc);
