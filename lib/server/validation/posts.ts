import { z } from 'zod'
import {
  getValidationErrorMessage,
  normalizeTextBlock,
  optionalNullableUrlSchema,
} from '@/lib/server/validation/common'

const optionalPostTextSchema = z
  .union([z.string(), z.undefined(), z.null()])
  .transform((value) => (typeof value === 'string' ? normalizeTextBlock(value) : ''))
  .refine((value) => value.length <= 1000, 'Content exceeds 1000 characters')

const optionalImageUrlSchema = optionalNullableUrlSchema('Image URL').transform((value) => value ?? null)

const optionalQuotedPostIdSchema = z
  .union([z.string().uuid('Invalid quoted post id'), z.undefined(), z.null()])
  .transform((value) => value ?? null)

const optionalPollOptionsSchema = z
  .union([z.array(z.string()), z.undefined(), z.null()])
  .transform((value) => (
    Array.isArray(value)
      ? value
          .map((option) => normalizeTextBlock(option))
          .filter((option) => option.length > 0)
      : []
  ))
  .refine(
    (options) => options.length === 0 || (options.length >= 2 && options.length <= 4),
    'Poll must have between 2 and 4 options',
  )

const optionalTagsSchema = z
  .union([z.array(z.string()), z.undefined(), z.null()])
  .transform((value) => (Array.isArray(value) ? value : []))

export const createPostPayloadSchema = z.object({
  content: optionalPostTextSchema,
  imageUrl: optionalImageUrlSchema,
  quotedPostId: optionalQuotedPostIdSchema,
  pollOptions: optionalPollOptionsSchema,
  tags: optionalTagsSchema,
}).strip().refine(
  (value) => value.content.length > 0 || Boolean(value.imageUrl) || value.pollOptions.length > 0,
  { message: 'Content, image, or poll is required' },
)

export const createCommentPayloadSchema = z.object({
  content: z
    .string()
    .transform(normalizeTextBlock)
    .refine((value) => value.length > 0, 'Content is required')
    .refine((value) => value.length <= 1000, 'Content exceeds 1000 characters'),
}).strip()

export const pollVotePayloadSchema = z.object({
  optionId: z.string().uuid('Invalid poll option id'),
}).strip()

export function getPostValidationErrorMessage(error: z.ZodError) {
  return getValidationErrorMessage(error)
}
