import type { DatabaseClient } from "@/lib/server/db"
import { toInt } from "@/lib/normalize"
import { canViewerAccessUserPosts } from "@/lib/server/privacy"
import type { CommunitySummary } from "@/lib/types"
import {
  canManageCommunityRoles,
  canModerateCommunityRequests,
  canReadCommunity,
  canWriteCommunityPost,
  type CommunityMembershipStatus,
  type CommunityRole,
  type CommunityVisibility,
} from "@/lib/server/communities/policy"

export type CommunityAccessRow = {
  id: string
  name: string
  description: string
  banner_url: string | null
  visibility: CommunityVisibility
  owner_user_id: string
  owner_username: string
  owner_display_name: string
  members_count: number | string
  posts_count: number | string
  created_at: string
  updated_at: string | null
  membership_status: "pending" | "accepted" | null
  membership_role: "owner" | "moderator" | "member" | null
}

type PostAccessRow = {
  id: string
  user_id: string
  community_id: string | null
  visibility: CommunityVisibility | null
  owner_user_id: string | null
  membership_status: "pending" | "accepted" | null
  membership_role: "owner" | "moderator" | "member" | null
}

type CommentAccessRow = {
  id: string
  comment_user_id: string
  post_id: string
  post_user_id: string
  community_id: string | null
  visibility: CommunityVisibility | null
  owner_user_id: string | null
  membership_status: "pending" | "accepted" | null
  membership_role: "owner" | "moderator" | "member" | null
}

function normalizeMembershipStatus(status: "pending" | "accepted" | null): CommunityMembershipStatus {
  return status ?? "none"
}

function normalizeRole(role: "owner" | "moderator" | "member" | null): CommunityRole {
  return role ?? "none"
}

function toCommunityViewerState(
  row: CommunityAccessRow,
  viewerUserId: string | null,
) {
  const isOwner = Boolean(viewerUserId && row.owner_user_id === viewerUserId)
  const membershipStatus = normalizeMembershipStatus(row.membership_status)
  const role = isOwner ? "owner" : normalizeRole(row.membership_role)

  return {
    communityId: row.id,
    visibility: row.visibility,
    ownerUserId: row.owner_user_id,
    membershipStatus,
    role,
    isOwner,
    canRead: canReadCommunity({
      visibility: row.visibility,
      membershipStatus,
      isOwner,
    }),
    canWrite: canWriteCommunityPost({
      membershipStatus,
      isOwner,
    }),
    canManageRequests: canModerateCommunityRequests({
      role,
      isOwner,
    }),
    canManageRoles: canManageCommunityRoles({
      role,
      isOwner,
    }),
  }
}

export function mapCommunitySummaryRow(
  row: CommunityAccessRow,
  viewerUserId: string | null,
): CommunitySummary {
  const viewerState = toCommunityViewerState(row, viewerUserId)

  return {
    id: row.id,
    name: row.name,
    description: row.description,
    banner_url: row.banner_url,
    visibility: row.visibility,
    owner_user_id: row.owner_user_id,
    owner_username: row.owner_username,
    owner_display_name: row.owner_display_name,
    members_count: toInt(row.members_count),
    posts_count: toInt(row.posts_count),
    created_at: row.created_at,
    updated_at: row.updated_at,
    membership_status: viewerState.membershipStatus,
    membership_role: viewerState.role,
    can_read: viewerState.canRead,
    can_write: viewerState.canWrite,
    can_manage_requests: viewerState.canManageRequests,
    can_manage_roles: viewerState.canManageRoles,
  }
}

export async function loadCommunityViewerState(
  db: DatabaseClient,
  viewerUserId: string | null,
  communityId: string,
) {
  const rows = await db<CommunityAccessRow[]>`
    SELECT c.id,
           c.name,
           c.description,
           to_jsonb(c)->>'banner_url' as banner_url,
           c.visibility,
           c.owner_user_id,
           owner.username as owner_username,
           owner.display_name as owner_display_name,
           c.members_count,
           c.posts_count,
           c.created_at,
           c.updated_at,
           ${viewerUserId
             ? db`cm.status`
             : db`NULL::text`} as membership_status,
           ${viewerUserId
             ? db`cm.role`
             : db`NULL::text`} as membership_role
    FROM communities c
    JOIN users owner ON owner.id = c.owner_user_id
    ${viewerUserId
      ? db`
        LEFT JOIN community_memberships cm
          ON cm.community_id = c.id
         AND cm.user_id = ${viewerUserId}
      `
      : db``}
    WHERE c.id = ${communityId}
    LIMIT 1
  `

  const row = rows[0]
  if (!row) {
    return null
  }

  return toCommunityViewerState(row, viewerUserId)
}

export async function loadPostAccessContext(
  db: DatabaseClient,
  viewerUserId: string | null,
  postId: string,
) {
  const rows = await db<PostAccessRow[]>`
    SELECT p.id,
           p.user_id,
           p.community_id,
           c.visibility,
           c.owner_user_id,
           ${viewerUserId
             ? db`cm.status`
             : db`NULL::text`} as membership_status,
           ${viewerUserId
             ? db`cm.role`
             : db`NULL::text`} as membership_role
    FROM posts p
    LEFT JOIN communities c ON c.id = p.community_id
    ${viewerUserId
      ? db`
        LEFT JOIN community_memberships cm
          ON cm.community_id = c.id
         AND cm.user_id = ${viewerUserId}
      `
      : db``}
    WHERE p.id = ${postId}
      AND p.moderation_status = 'visible'
    LIMIT 1
  `

  const row = rows[0]
  if (!row) {
    return null
  }

  if (!row.community_id || !row.visibility || !row.owner_user_id) {
    return {
      postId: row.id,
      authorUserId: row.user_id,
      communityId: null,
      canRead: await canViewerAccessUserPosts(viewerUserId, row.user_id),
      canWrite: false,
      isCommunityPost: false,
    }
  }

  const state = toCommunityViewerState({
    id: row.community_id,
    name: "",
    description: "",
    banner_url: null,
    visibility: row.visibility,
    owner_user_id: row.owner_user_id,
    owner_username: "",
    owner_display_name: "",
    members_count: 0,
    posts_count: 0,
    created_at: "",
    updated_at: null,
    membership_status: row.membership_status,
    membership_role: row.membership_role,
  }, viewerUserId)

  return {
    postId: row.id,
    authorUserId: row.user_id,
    communityId: row.community_id,
    canRead: state.canRead,
    canWrite: state.canWrite,
    canManagePosts: state.canManageRequests,
    isCommunityPost: true,
  }
}

export async function loadCommentAccessContext(
  db: DatabaseClient,
  viewerUserId: string | null,
  commentId: string,
) {
  const rows = await db<CommentAccessRow[]>`
    SELECT c.id,
           c.user_id as comment_user_id,
           c.post_id,
           p.user_id as post_user_id,
           p.community_id,
           comm.visibility,
           comm.owner_user_id,
           ${viewerUserId
             ? db`cm.status`
             : db`NULL::text`} as membership_status,
           ${viewerUserId
             ? db`cm.role`
             : db`NULL::text`} as membership_role
    FROM comments c
    JOIN posts p ON p.id = c.post_id
    LEFT JOIN communities comm ON comm.id = p.community_id
    ${viewerUserId
      ? db`
        LEFT JOIN community_memberships cm
          ON cm.community_id = comm.id
         AND cm.user_id = ${viewerUserId}
      `
      : db``}
    WHERE c.id = ${commentId}
      AND p.moderation_status = 'visible'
    LIMIT 1
  `

  const row = rows[0]
  if (!row) {
    return null
  }

  if (!row.community_id || !row.visibility || !row.owner_user_id) {
    return {
      commentId: row.id,
      commentUserId: row.comment_user_id,
      postId: row.post_id,
      postUserId: row.post_user_id,
      communityId: null,
      canRead: await canViewerAccessUserPosts(viewerUserId, row.post_user_id),
      canWrite: false,
      isCommunityPost: false,
    }
  }

  const state = toCommunityViewerState({
    id: row.community_id,
    name: "",
    description: "",
    banner_url: null,
    visibility: row.visibility,
    owner_user_id: row.owner_user_id,
    owner_username: "",
    owner_display_name: "",
    members_count: 0,
    posts_count: 0,
    created_at: "",
    updated_at: null,
    membership_status: row.membership_status,
    membership_role: row.membership_role,
  }, viewerUserId)

  return {
    commentId: row.id,
    commentUserId: row.comment_user_id,
    postId: row.post_id,
    postUserId: row.post_user_id,
    communityId: row.community_id,
    canRead: state.canRead,
    canWrite: state.canWrite,
    isCommunityPost: true,
  }
}
