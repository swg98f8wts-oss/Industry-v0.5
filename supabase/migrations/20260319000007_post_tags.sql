create table if not exists post_tags (
  post_id uuid not null references posts(id) on delete cascade,
  tag text not null,
  created_at timestamptz not null default now(),
  primary key (post_id, tag),
  check (char_length(tag) > 0)
);

create index if not exists post_tags_tag_idx
  on post_tags (tag, post_id);

insert into post_tags (post_id, tag)
select distinct p.id, lower(matches[1])
from posts p
cross join lateral regexp_matches(p.content, '#([^[:space:]#.,!?;:(){}]+)', 'g') as matches
on conflict (post_id, tag) do nothing;
