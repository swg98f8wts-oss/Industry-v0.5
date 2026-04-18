export type CommunityVisibility = "public" | "restricted" | "private"
export type CommunityMembershipStatus = "none" | "pending" | "accepted"
export type CommunityRole = "owner" | "moderator" | "member" | "none"

export function isAcceptedCommunityMember(status: CommunityMembershipStatus) {
  return status === "accepted"
}

export function canReadCommunity({
  visibility,
  membershipStatus,
  isOwner,
}: {
  visibility: CommunityVisibility
  membershipStatus: CommunityMembershipStatus
  isOwner: boolean
}) {
  if (isOwner) {
    return true
  }

  if (visibility === "private") {
    return isAcceptedCommunityMember(membershipStatus)
  }

  return true
}

export function canWriteCommunityPost({
  membershipStatus,
  isOwner,
}: {
  membershipStatus: CommunityMembershipStatus
  isOwner: boolean
}) {
  return isOwner || isAcceptedCommunityMember(membershipStatus)
}

export function canModerateCommunityRequests({
  role,
  isOwner,
}: {
  role: CommunityRole
  isOwner: boolean
}) {
  return isOwner || role === "owner" || role === "moderator"
}

export function canManageCommunityRoles({
  role,
  isOwner,
}: {
  role: CommunityRole
  isOwner: boolean
}) {
  return isOwner || role === "owner"
}

export function resolveJoinStatusForVisibility(visibility: CommunityVisibility): Exclude<CommunityMembershipStatus, "none"> {
  return visibility === "public" ? "accepted" : "pending"
}
