import { z } from 'zod'
import { getValidationErrorMessage } from '@/lib/server/validation/common'

const notificationModeSchema = z.enum(['off', 'all', 'selected'])

export const notificationModeUpdatePayloadSchema = z.object({
  mode: notificationModeSchema,
}).strip()

export const notificationWatchlistUpdatePayloadSchema = z.object({
  targetUserId: z.string().uuid('Invalid target user id'),
  enabled: z.boolean(),
}).strip()

export function getSettingsValidationErrorMessage(error: z.ZodError) {
  return getValidationErrorMessage(error)
}
