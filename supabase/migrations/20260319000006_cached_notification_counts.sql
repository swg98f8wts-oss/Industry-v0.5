alter table users
  add column if not exists unread_notifications_count integer not null default 0;

update users u
set unread_notifications_count = counts.unread_count
from (
  select recipient_user_id, count(*)::integer as unread_count
  from notifications
  where read_at is null
  group by recipient_user_id
) counts
where u.id = counts.recipient_user_id;

update users
set unread_notifications_count = 0
where id not in (
  select distinct recipient_user_id
  from notifications
  where read_at is null
);
