import { withDbRetry } from '@/lib/server/db'
import { createMentionNotifications, createNotification, deleteFollowNotification, deleteLikeNotification } from '@/lib/notifications'
import {
  invalidateFeedCachesForUserAndFollowers,
  invalidateFeedCachesForUsers,
  invalidateGuestForYouFeedCaches,
  invalidateUserProfileCaches,
} from '@/lib/server/cache/invalidation'
import { getBackgroundJobConfig } from '@/lib/server/jobs/config'
import { claimPendingBackgroundJobs, completeBackgroundJob, failBackgroundJob } from '@/lib/server/jobs/queue'
import type { BackgroundJob, BackgroundJobPayloadMap } from '@/lib/server/jobs/types'
import {
  refreshForYouCandidateSetForUserAndFollowers,
  refreshForYouCandidateSets,
} from '@/lib/server/feed/for-you-pipeline'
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

export async function processPendingBackgroundJobs(options: { limit?: number } = {}) {
  const limit = options.limit ?? getBackgroundJobConfig().batchSize

  return observeAsync('jobs.process.batch', async () => {
    const jobs = await claimPendingBackgroundJobs(limit)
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
    }
  })
}

export async function processPendingBackgroundJobsSafely(options: { limit?: number } = {}) {
  try {
    return await processPendingBackgroundJobs(options)
  } catch (error) {
    console.error('Background job batch error:', error)
    return {
      claimed: 0,
      processed: 0,
      failed: 0,
    }
  }
}
