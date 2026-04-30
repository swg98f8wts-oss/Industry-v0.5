create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  host_id uuid not null references users(id) on delete cascade,
  post_id uuid references posts(id) on delete set null,
  provider_room_id text,
  event_type text not null default 'audio',
  status text not null default 'live',
  visibility text not null default 'public',
  created_at timestamptz not null default now(),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  constraint events_event_type_check check (event_type in ('audio', 'video')),
  constraint events_status_check check (status in ('live', 'ended')),
  constraint events_visibility_check check (visibility in ('public', 'followers', 'private')),
  constraint events_title_length_check check (char_length(title) between 1 and 120),
  constraint events_description_length_check check (description is null or char_length(description) <= 800)
);

create table if not exists event_participants (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role text not null default 'listener',
  mic_status text not null default 'muted',
  camera_status text not null default 'off',
  hand_raised boolean not null default false,
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  unique(event_id, user_id),
  constraint event_participants_role_check check (role in ('host', 'speaker', 'listener')),
  constraint event_participants_mic_status_check check (mic_status in ('muted', 'unmuted')),
  constraint event_participants_camera_status_check check (camera_status in ('on', 'off'))
);

create table if not exists event_reports (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  reporter_id uuid not null references users(id) on delete cascade,
  target_user_id uuid references users(id) on delete set null,
  reason text not null,
  created_at timestamptz not null default now(),
  constraint event_reports_reason_length_check check (char_length(reason) between 1 and 500)
);

create index if not exists events_status_idx on events(status);
create index if not exists events_event_type_idx on events(event_type);
create index if not exists events_host_id_idx on events(host_id);
create index if not exists events_status_started_at_idx on events(status, started_at desc, id desc);
create index if not exists event_participants_event_id_idx on event_participants(event_id);
create index if not exists event_participants_user_id_idx on event_participants(user_id);
create index if not exists event_reports_event_id_idx on event_reports(event_id);
