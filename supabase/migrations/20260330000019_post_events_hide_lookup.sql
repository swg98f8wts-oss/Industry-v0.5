create index if not exists post_events_user_event_post_id_idx
  on post_events(user_id, event_type, post_id);
