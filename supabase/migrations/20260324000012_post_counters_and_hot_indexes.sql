alter table posts
  add column if not exists likes_count integer not null default 0,
  add column if not exists comments_count integer not null default 0,
  add column if not exists reposts_count integer not null default 0,
  add column if not exists bookmarks_count integer not null default 0;

with aggregated_counts as (
  select p.id,
         coalesce(l.likes_count, 0) as likes_count,
         coalesce(c.comments_count, 0) as comments_count,
         coalesce(r.reposts_count, 0) as reposts_count,
         coalesce(b.bookmarks_count, 0) as bookmarks_count
  from posts p
  left join (
    select post_id, count(*)::int as likes_count
    from likes
    group by post_id
  ) l on l.post_id = p.id
  left join (
    select post_id, count(*)::int as comments_count
    from comments
    group by post_id
  ) c on c.post_id = p.id
  left join (
    select post_id, count(*)::int as reposts_count
    from reposts
    group by post_id
  ) r on r.post_id = p.id
  left join (
    select post_id, count(*)::int as bookmarks_count
    from bookmarks
    group by post_id
  ) b on b.post_id = p.id
)
update posts p
set likes_count = aggregated_counts.likes_count,
    comments_count = aggregated_counts.comments_count,
    reposts_count = aggregated_counts.reposts_count,
    bookmarks_count = aggregated_counts.bookmarks_count
from aggregated_counts
where aggregated_counts.id = p.id;

create index if not exists posts_created_at_id_idx
  on posts(created_at desc, id desc);

create index if not exists posts_non_repost_created_at_id_idx
  on posts(created_at desc, id desc)
  where is_repost = false;

create index if not exists posts_user_id_non_repost_created_at_id_idx
  on posts(user_id, created_at desc, id desc)
  where is_repost = false;

create index if not exists comments_post_id_created_at_id_idx
  on comments(post_id, created_at asc, id asc);

create index if not exists follows_following_id_idx
  on follows(following_id);
