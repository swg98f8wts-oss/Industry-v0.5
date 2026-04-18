CREATE TABLE IF NOT EXISTS post_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  url text NOT NULL,
  media_type text NOT NULL CHECK (media_type IN ('image', 'video')),
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS post_media_post_id_position_idx
  ON post_media(post_id, position, created_at);

CREATE UNIQUE INDEX IF NOT EXISTS post_media_post_id_position_unique_idx
  ON post_media(post_id, position);

INSERT INTO post_media (post_id, url, media_type, position)
SELECT p.id, p.image_url, 'image', 0
FROM posts p
WHERE p.image_url IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM post_media pm
    WHERE pm.post_id = p.id
  );
