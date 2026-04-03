export type BackgroundJobType =
  | 'post_like_side_effects'
  | 'comment_create_side_effects'
  | 'comment_delete_side_effects'
  | 'follow_side_effects'
  | 'storage_delete_public_files'

export type BackgroundJobPayloadMap = {
  post_like_side_effects: {
    actorUserId: string
    postId: string
    postOwnerId: string | null
    liked: boolean
  }
  comment_create_side_effects: {
    actorUserId: string
    postId: string
    postOwnerId: string | null
    commentId: string
    content: string
  }
  comment_delete_side_effects: {
    actorUserId: string
    postOwnerId: string | null
  }
  follow_side_effects: {
    actorUserId: string
    targetUserId: string
    following: boolean
  }
  storage_delete_public_files: {
    urls: string[]
  }
}

export type BackgroundJob<T extends BackgroundJobType = BackgroundJobType> = {
  id: string
  jobType: T
  payload: BackgroundJobPayloadMap[T]
  attempts: number
  maxAttempts: number
}
