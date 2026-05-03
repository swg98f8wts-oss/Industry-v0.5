create table if not exists event_invites (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  token_hash text not null unique,
  created_by_user_id uuid not null references users(id) on delete cascade,
  accepted_by_user_id uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  accepted_at timestamptz
);

create index if not exists event_invites_event_id_idx on event_invites(event_id);
create index if not exists event_invites_token_hash_idx on event_invites(token_hash);
create index if not exists event_invites_unused_idx
  on event_invites(event_id, expires_at)
  where accepted_at is null;
