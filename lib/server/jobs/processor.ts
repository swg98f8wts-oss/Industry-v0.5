import { withDbRetry } from '@/lib/server/db'
import { createMentionNotifications, createNotification, deleteFollowNotification, deleteLikeNotification } from '@/lib/notifications'
import {
  invalidateFeedCachesForUserAndFollowers,
  invalidateFeedCachesForUsers,
  invalidateGuestForYouFeedCaches,
  invalidateUserProfileCaches,
} from '@/lib/server/cache/invalidation'
import { getBackgroundJobConfig } from '@/lib/server/jobs/config'
import {
  claimPendingBackgroundJobs,
  completeBackgroundJob,
  failBackgroundJob,
  getBackgroundJobBacklog,
} from '@/lib/server/jobs/queue'
import type { BackgroundJob, BackgroundJobPayloadMap } from '@/lib/server/jobs/types'
import {
  refreshForYouCandidateSetForUserAndFollowers,
  refreshForYouCandidateSets,
} from '@/lib/server/feed/for-you-pipeline'
import { isCacheDegraded } from '@/lib/server/cache/service'
import { incrementCounter, observeAsync } from '@/lib/server/observability/store'

async function handlePostLikeSideEffects(payload: BackgroundJobPayloadMap['post_like_side_effects']) {
  if (payload.postOwnerId) {
    await withDbRetry(async (db) => {
      if (payload.liked) {
        await createNotification(db, {
          recipientUserId: payload.postOwnerId as string,
          actorUserId: payload.actorUserId,
          type: 'like',
          postId: payload.postId,
        })
        return
      }

      await deleteLikeNotification(db, {
        recipientUserId: payload.postOwnerId as string,
        actorUserId: payload.actorUserId,
        postId: payload.postId,
      })
    })
  }

  await invalidateFeedCachesForUsers([payload.actorUserId, payload.postOwnerId])
  await invalidateGuestForYouFeedCaches()
  if (payload.postOwnerId) {
    await invalidateFeedCachesForUserAndFollowers(payload.postOwnerId)
  }

  await refreshForYouCandidateSets([payload.actorUserId, payload.postOwnerId, null])
  if (payload.postOwnerId) {
    await refreshForYouCandidateSetForUserAndFollowers(payload.postOwnerId)
  }
}

async function handleCommentCreateSideEffects(
  payload: BackgroundJobPayloadMap['comment_create_side_effects'],
) {
  const postOwnerId = payload.postOwnerId

  if (postOwnerId) {
    await withDbRetry((db) =>
      createNotification(db, {
        recipientUserId: postOwnerId,
        actorUserId: payload.actorUserId,
        type: 'comment',
        postId: payload.postId,
        commentId: payload.commentId,
      }),
    )
  }

  if (payload.content.trim().length > 0) {
    await withDbRetry((db) =>
      createMentionNotifications(db, {
        actorUserId: payload.actorUserId,
        content: payload.content,
        postId: payload.postId,
        commentId: payload.commentId,
      }),
    )
  }

  await invalidateFeedCachesForUsers([payload.actorUserId, payload.postOwnerId])
  await invalidateGuestForYouFeedCaches()
  if (payload.postOwnerId) {
    await invalidateFeedCachesForUserAndFollowers(payload.postOwnerId)
  }

  await refreshForYouCandidateSets([payload.actorUserId, payload.postOwnerId, null])
  if (payload.postOwnerId) {
    await refreshForYouCandidateSetForUserAndFollowers(payload.postOwnerId)
  }
}

async function handleCommentDeleteSideEffects(
  payload: BackgroundJobPayloadMap['comment_delete_side_effects'],
) {
  await invalidateFeedCachesForUsers([payload.actorUserId, payload.postOwnerId])
  await invalidateGuestForYouFeedCaches()
  if (payload.postOwnerId) {
    await invalidateFeedCachesForUserAndFollowers(payload.postOwnerId)
  }

  await refreshForYouCandidateSets([payload.actorUserId, payload.postOwnerId, null])
  if (payload.postOwnerId) {
    await refreshForYouCandidateSetForUserAndFollowers(payload.postOwnerId)
  }
}

async function handleFollowSideEffects(payload: BackgroundJobPayloadMap['follow_side_effects']) {
  await withDbRetry(async (db) => {
    if (payload.following) {
      await createNotification(db, {
        recipientUserId: payload.targetUserId,
        actorUserId: payload.actorUserId,
        type: 'follow',
      })
      return
    }

    await deleteFollowNotification(db, {
      recipientUserId: payload.targetUserId,
      actorUserId: payload.actorUserId,
    })
  })

  await invalidateFeedCachesForUsers([payload.actorUserId, payload.targetUserId])
  await invalidateUserProfileCaches({ userIds: [payload.actorUserId, payload.targetUserId] })
  await refreshForYouCandidateSets([payload.actorUserId, payload.targetUserId])
  await refreshForYouCandidateSetForUserAndFollowers(payload.targetUserId)
}

async function processJob(job: BackgroundJob) {
  switch (job.jobType) {
    case 'post_like_side_effects':
      await handlePostLikeSideEffects(
        (job as BackgroundJob<'post_like_side_effects'>).payload,
      )
      return
    case 'comment_create_side_effects':
      await handleCommentCreateSideEffects(
        (job as BackgroundJob<'comment_create_side_effects'>).payload,
      )
      return
    case 'comment_delete_side_effects':
      await handleCommentDeleteSideEffects(
        (job as BackgroundJob<'comment_delete_side_effects'>).payload,
      )
      return
    case 'follow_side_effects':
      await handleFollowSideEffects(
        (job as BackgroundJob<'follow_side_effects'>).payload,
      )
      return
    default:
      throw new Error(`Unsupported background job type: ${job.jobType}`)
  }
}

type BackgroundJobProcessingSource = 'manual' | 'scheduler' | 'immediate'

type BackgroundJobProcessingPlan = {
  source: BackgroundJobProcessingSource
  requestedLimit: number | null
  effectiveLimit: number
  skipped: boolean
  skipReason: 'cache_degraded' | 'backlog' | null
  throttled: boolean
  throttleReason: 'cache_degraded' | 'backlog' | null
  backlog: {
    pending: number
    processing: number
    total: number
  }
  cacheDegraded: boolean
}

async function getBackgroundJobProcessingPlan(options: {
  limit?: number
  source?: BackgroundJobProcessingSource
} = {}): Promise<BackgroundJobProcessingPlan> {
  const config = getBackgroundJobConfig()
  const source = options.source ?? 'manual'
  const requestedLimit = options.limit ?? null
  const backlog = await getBackgroundJobBacklog()
  const cacheDegraded = isCacheDegraded()

  if (source === 'immediate') {
    if (cacheDegraded) {
      incrementCounter('jobs.process.skipped.immediate.cache_degraded')
      return {
        source,
        requestedLimit,
        effectiveLimit: 0,
        skipped: true,
        skipReason: 'cache_degraded',
        throttled: false,
        throttleReason: null,
        backlog,
        cacheDegraded,
      }
    }

    if (backlog.total >= config.immediateSkipBacklogThreshold) {
      incrementCounter('jobs.process.skipped.immediate.backlog')
      return {
        source,
        requestedLimit,
        effectiveLimit: 0,
        skipped: true,
        skipReason: 'backlog',
        throttled: false,
        throttleReason: null,
        backlog,
        cacheDegraded,
      }
    }

    return {
      source,
      requestedLimit,
      effectiveLimit: Math.max(1, Math.min(options.limit ?? config.immediateBatchSize, config.immediateBatchSize)),
      skipped: false,
      skipReason: null,
      throttled: false,
      throttleReason: null,
      backlog,
      cacheDegraded,
    }
  }

  let effectiveLimit = Math.max(1, Math.min(options.limit ?? config.batchSize, config.batchSize))
  let throttleReason: 'cache_degraded' | 'backlog' | null = null

  if (cacheDegraded) {
    effectiveLimit = Math.min(effectiveLimit, config.degradedBatchSize)
    throttleReason = 'cache_degraded'
    incrementCounter('jobs.process.throttled.scheduler.cache_degraded')
  } else if (backlog.total >= config.recomputeBacklogThreshold) {
    effectiveLimit = Math.min(effectiveLimit, config.degradedBatchSize)
    throttleReason = 'backlog'
    incrementCounter('jobs.process.throttled.scheduler.backlog')
  }

  return {
    source,
    requestedLimit,
    effectiveLimit,
    skipped: false,
    skipReason: null,
    throttled: throttleReason !== null,
    throttleReason,
    backlog,
    cacheDegraded,
  }
}

export async function processPendingBackgroundJobs(options: {
  limit?: number
  source?: BackgroundJobProcessingSource
} = {}) {
  const plan = await getBackgroundJobProcessingPlan(options)

  if (plan.skipped) {
    return {
      claimed: 0,
      processed: 0,
      failed: 0,
      ...plan,
    }
  }

  return observeAsync('jobs.process.batch', async () => {
    const jobs = await claimPendingBackgroundJobs(plan.effectiveLimit)
    let processed = 0
    let failed = 0

    for (const job of jobs) {
      try {
        await processJob(job)
        await completeBackgroundJob(job.id)
        incrementCounter('jobs.processed')
        incrementCounter(`jobs.processed.${job.jobType}`)
        processed += 1
      } catch (error) {
        failed += 1
        await failBackgroundJob(job, error)
        console.error('Background job processing error:', {
          jobId: job.id,
          jobType: job.jobType,
          attempts: job.attempts,
          error,
        })
      }
    }

    return {
      claimed: jobs.length,
      processed,
      failed,
      ...plan,
    }
  })
}

export async function processPendingBackgroundJobsSafely(options: {
  limit?: number
  source?: BackgroundJobProcessingSource
} = {}) {
  try {
    return await processPendingBackgroundJobs(options)
  } catch (error) {
    console.error('Background job batch error:', error)
    return {
      claimed: 0,
      processed: 0,
      failed: 0,
      source: options.source ?? 'manual',
      requestedLimit: options.limit ?? null,
      effectiveLimit: 0,
      skipped: true,
      skipReason: null,
      throttled: false,
      throttleReason: null,
      backlog: {
        pending: 0,
        processing: 0,
        total: 0,
      },
      cacheDegraded: isCacheDegraded(),
    }
  }
}

export async function processImmediateBackgroundJobsSafely() {
  return processPendingBackgroundJobsSafely({
    limit: getBackgroundJobConfig().immediateBatchSize,
    source: 'immediate',
  })
}

export async function processScheduledBackgroundJobsSafely(options: { limit?: number } = {}) {
  return processPendingBackgroundJobsSafely({
    ...options,
    source: 'scheduler',
  })
}
