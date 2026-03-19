create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null references users(id) on delete cascade,
  actor_user_id uuid not null references users(id) on delete cascade,
  type text not null check (type in ('follow', 'like', 'comment', 'mention')),
  post_id uuid references posts(id) on delete cascade,
  comment_id uuid references comments(id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check (recipient_user_id <> actor_user_id)
);

create index if not exists notifications_recipient_created_idx
  on notifications (recipient_user_id, created_at desc);

create index if not exists notifications_unread_idx
  on notifications (recipient_user_id, read_at)
  where read_at is null;

create index if not exists notifications_post_id_idx
  on notifications (post_id);

create index if not exists notifications_actor_idx
  on notifications (actor_user_id, recipient_user_id, type);
