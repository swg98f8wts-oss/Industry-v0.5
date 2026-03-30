import { z } from 'zod'
import { getValidationErrorMessage } from '@/lib/server/validation/common'

const notificationModeSchema = z.enum(['off', 'enabled', 'all', 'selected'])

export const notificationModeUpdatePayloadSchema = z.object({
  mode: notificationModeSchema,
}).strip()

export const notificationWatchlistUpdatePayloadSchema = z.object({
  targetUserId: z.string().uuid('Invalid target user id'),
  enabled: z.boolean(),
}).strip()

export const privacySettingsUpdatePayloadSchema = z.object({
  privateAccount: z.boolean().optional(),
  allowMessages: z.boolean().optional(),
}).strip().refine(
  (value) => Object.keys(value).length > 0,
  { message: 'Provide at least one privacy field' },
)

export const followRequestDecisionPayloadSchema = z.object({
  followerUserId: z.string().uuid('Invalid follower user id'),
  action: z.enum(['approve', 'decline']),
}).strip()

export function getSettingsValidationErrorMessage(error: z.ZodError) {
  return getValidationErrorMessage(error)
}
