create index if not exists posts_user_id_created_at_idx
on posts(user_id, created_at desc);
