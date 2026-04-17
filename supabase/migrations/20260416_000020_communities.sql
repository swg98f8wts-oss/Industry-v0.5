create table if not exists communities (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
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
  constraint community_memberships_role_check check (role in ('owner', 'member'))
);

alter table posts
  add column if not exists community_id uuid references communities(id) on delete cascade;

create index if not exists communities_created_at_id_idx
  on communities(created_at desc, id desc);

create index if not exists communities_owner_user_id_created_at_idx
  on communities(owner_user_id, created_at desc, id desc);

create index if not exists communities_visibility_created_at_idx
  on communities(visibility, created_at desc, id desc);

create index if not exists communities_name_lower_trgm_idx
  on communities using gin (lower(name) gin_trgm_ops);

create index if not exists communities_description_lower_trgm_idx
  on communities using gin (lower(description) gin_trgm_ops);

create index if not exists community_memberships_user_status_created_idx
  on community_memberships(user_id, status, created_at desc);

create index if not exists community_memberships_community_status_created_idx
  on community_memberships(community_id, status, created_at desc);

create index if not exists community_memberships_community_role_status_idx
  on community_memberships(community_id, role, status);

create index if not exists posts_community_id_created_at_id_idx
  on posts(community_id, created_at desc, id desc);

create index if not exists posts_global_created_at_id_idx
  on posts(created_at desc, id desc)
  where community_id is null;
