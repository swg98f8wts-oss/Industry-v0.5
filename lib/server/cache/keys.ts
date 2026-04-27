function cursorSegment(cursor: string | null | undefined) {
  return cursor && cursor.length > 0 ? cursor : 'first'
}

function normalizeUserKey(userId: string | null | undefined) {
  return userId && userId.length > 0 ? userId : 'guest'
}

export const cacheKeys = {
  feedForYou(input: { userId: string | null; cursor?: string | null; pageSize: number }) {
    return `feed:for_you:${normalizeUserKey(input.userId)}:${input.pageSize}:${cursorSegment(input.cursor)}`
  },
  feedForYouCandidatesLatest(userId: string | null) {
    return `feed:candidates:for_you:${normalizeUserKey(userId)}:latest`
  },
  feedForYouCandidatesSnapshot(input: { userId: string | null; snapshotToken: string }) {
    return `feed:candidates:for_you:${normalizeUserKey(input.userId)}:snapshot:${input.snapshotToken}`
  },
  feedForYouRecomputeLock(userId: string | null) {
    return `feed:candidates:for_you:${normalizeUserKey(userId)}:lock`
  },
  feedFollowing(input: { userId: string; cursor?: string | null; pageSize: number }) {
    return `feed:following:${input.userId}:${input.pageSize}:${cursorSegment(input.cursor)}`
  },
  searchTags(query: string) {
    return `search:tags:${query.toLowerCase()}`
  },
  searchTrending() {
    return 'search:trending:v2'
  },
  aiShareInsight(inputHash: string) {
    return `ai:share_insight:${inputHash}`
  },
  aiFactCheck(inputHash: string) {
    return `ai:fact_check:${inputHash}`
  },
  userProfilePublicById(userId: string) {
    return `user:profile:public:id:${userId}`
  },
  userProfilePublicByUsername(username: string) {
    return `user:profile:public:username:${username.toLowerCase()}`
  },
  userProfilePrivate(userId: string) {
    return `user:profile:private:${userId}`
  },
  rateLimit(scope: string, identifier: string) {
    return `rate_limit:${scope}:${identifier}`
  },
  authFailedLoginCounter(identifier: string) {
    return `security:auth_failed_login:${identifier}`
  },
  authFailedLoginLock(identifier: string) {
    return `security:auth_login_lock:${identifier}`
  },
}

export const cachePrefixes = {
  feedForYou(userId: string | null) {
    return `feed:for_you:${normalizeUserKey(userId)}:`
  },
  feedForYouCandidates(userId: string | null) {
    return `feed:candidates:for_you:${normalizeUserKey(userId)}:`
  },
  feedFollowing(userId: string) {
    return `feed:following:${userId}:`
  },
  searchTags() {
    return 'search:tags:'
  },
  searchTrending() {
    return 'search:trending:'
  },
  aiShareInsight() {
    return 'ai:share_insight:'
  },
  aiFactCheck() {
    return 'ai:fact_check:'
  },
  userProfilePublicById(userId: string) {
    return `user:profile:public:id:${userId}`
  },
  userProfilePublicByUsername(username?: string) {
    return username
      ? `user:profile:public:username:${username.toLowerCase()}`
      : 'user:profile:public:username:'
  },
  userProfilePrivate(userId: string) {
    return `user:profile:private:${userId}`
  },
}
