alter table community_memberships
  drop constraint if exists community_memberships_role_check;

alter table community_memberships
  add constraint community_memberships_role_check
  check (role in ('owner', 'moderator', 'member'));
