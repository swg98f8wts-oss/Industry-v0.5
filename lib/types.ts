export interface User {
  id: string
  username: string
  display_name: string
  email?: string
  bio: string
  location: string
  avatar_color: string
  avatar_initials: string
  banner_url?: string
  created_at: string
  following_count?: number
  followers_count?: number
  posts_count?: number
  is_following?: boolean
}

export interface Post {
  id: string
  content: string
  image_url: string | null
  quoted_post_id: string | null
  is_repost: boolean
  original_post_id: string | null
  created_at: string
  user_id: string
  username: string
  display_name: string
  avatar_color: string
  avatar_initials: string
  likes_count: number
  comments_count: number
  reposts_count: number
  liked: boolean
  reposted: boolean
  bookmarked: boolean
  quoted_post: {
    id: string
    content: string
    image_url: string | null
    username: string
    display_name: string
    avatar_color: string
    avatar_initials: string
  } | null
}

export interface Comment {
  id: string
  content: string
  created_at: string
  user_id: string
  username: string
  display_name: string
  avatar_color: string
  avatar_initials: string
}
