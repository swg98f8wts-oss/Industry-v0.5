export interface User {
  id: string
  username: string
  display_name: string
  email?: string
  is_private?: boolean
  allow_messages?: boolean
  bio: string
  location: string
  avatar_url?: string | null
  avatar_color: string
  avatar_initials: string
  banner_url?: string | null
  created_at: string
  following_count?: number
  followers_count?: number
  posts_count?: number
  is_following?: boolean
  follow_status?: "none" | "pending" | "accepted"
  enabled?: boolean
}

export interface SearchTag {
  tag: string
  count: number
}

export interface AppNotification {
  id: string
  type:
    | "follow"
    | "like"
    | "comment"
    | "mention"
    | "security_email_changed"
    | "security_password_changed"
  post_id?: string | null
  comment_id?: string | null
  created_at: string
  read_at?: string | null
  post_preview?: string | null
  comment_preview?: string | null
  actor: {
    id: string
    username: string
    display_name: string
    avatar_url?: string | null
    avatar_color: string
    avatar_initials: string
  }
}

export interface PollOption {
  id: string
  label: string
  position: number
  votes_count: number
  percentage: number
}

export interface PostPoll {
  id: string
  total_votes: number
  user_vote_option_id: string | null
  options: PollOption[]
}

export interface PostMedia {
  id?: string
  url: string
  type: "image" | "video"
  position: number
}

export interface Post {
  id: string
  content: string
  tags?: string[]
  image_url: string | null
  media?: PostMedia[]
  quoted_post_id: string | null
  is_repost: boolean
  original_post_id: string | null
  created_at: string
  user_id: string
  username: string
  display_name: string
  avatar_url?: string | null
  avatar_color: string
  avatar_initials: string
  likes_count: number
  comments_count: number
  reposts_count: number
  bookmarks_count?: number
  liked: boolean
  reposted: boolean
  bookmarked: boolean
  poll: PostPoll | null
  quoted_post: {
    id: string
    content: string
    image_url: string | null
    username: string
    display_name: string
    avatar_url?: string | null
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
  avatar_url?: string | null
  avatar_color: string
  avatar_initials: string
  likes_count: number
  liked: boolean
}
