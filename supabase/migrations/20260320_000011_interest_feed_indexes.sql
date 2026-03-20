create index if not exists comments_user_id_created_at_post_id_idx
on comments(user_id, created_at desc, post_id);

create index if not exists likes_user_id_created_at_post_id_idx
on likes(user_id, created_at desc, post_id);

create index if not exists bookmarks_user_id_created_at_post_id_idx
on bookmarks(user_id, created_at desc, post_id);

create index if not exists reposts_user_id_created_at_post_id_idx
on reposts(user_id, created_at desc, post_id);
