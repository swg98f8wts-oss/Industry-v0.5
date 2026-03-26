import { z } from 'zod'
import {
  displayNameSchema,
  getValidationErrorMessage,
  optionalNullableUrlSchema,
  optionalTrimmedStringSchema,
  usernameSchema,
} from '@/lib/server/validation/common'

export const updateProfilePayloadSchema = z.object({
  username: usernameSchema.optional(),
  displayName: displayNameSchema.optional(),
  bio: optionalTrimmedStringSchema('Bio', 280),
  location: optionalTrimmedStringSchema('Location', 80),
  avatarUrl: optionalNullableUrlSchema('Avatar URL'),
  bannerUrl: optionalNullableUrlSchema('Banner URL'),
}).strip().refine(
  (value) => Object.keys(value).length > 0,
  { message: 'At least one profile field is required' },
)

export function getProfileValidationErrorMessage(error: z.ZodError) {
  return getValidationErrorMessage(error)
}
