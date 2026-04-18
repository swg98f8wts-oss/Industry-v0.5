import { z } from 'zod'
import {
  getValidationErrorMessage,
  normalizeTextBlock,
  optionalNullableUrlSchema,
} from '@/lib/server/validation/common'
import { getPrimaryImageUrl } from '@/lib/post-media'

const optionalPostTextSchema = z
  .union([z.string(), z.undefined(), z.null()])
  .transform((value) => (typeof value === 'string' ? normalizeTextBlock(value) : ''))
  .refine((value) => value.length <= 1000, 'Content exceeds 1000 characters')

const optionalImageUrlSchema = optionalNullableUrlSchema('Image URL').transform((value) => value ?? null)

const postMediaItemSchema = z.object({
  url: z.string().trim().url('Media URL is invalid'),
  type: z.enum(['image', 'video']).catch('image'),
}).strip()

const optionalPostMediaSchema = z
  .union([z.array(postMediaItemSchema), z.undefined(), z.null()])
  .transform((value) => (Array.isArray(value) ? value.slice(0, 4) : []))

const optionalQuotedPostIdSchema = z
  .union([z.string().uuid('Invalid quoted post id'), z.undefined(), z.null()])
  .transform((value) => value ?? null)

const optionalCommunityIdSchema = z
  .union([z.string().uuid('Invalid community id'), z.undefined(), z.null()])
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
  media: optionalPostMediaSchema,
  quotedPostId: optionalQuotedPostIdSchema,
  communityId: optionalCommunityIdSchema,
  pollOptions: optionalPollOptionsSchema,
  tags: optionalTagsSchema,
}).strip()
  .transform((value) => {
    const media = value.media.length > 0
      ? value.media.map((item, index) => ({
          ...item,
          position: index,
        }))
      : value.imageUrl
        ? [{
            url: value.imageUrl,
            type: 'image' as const,
            position: 0,
          }]
        : []

    return {
      ...value,
      media,
      imageUrl: getPrimaryImageUrl(media) ?? value.imageUrl,
    }
  })
  .refine(
    (value) => value.media.length === 0 || value.media.length <= 4,
    { message: 'Post can have up to 4 media items' },
  )
  .refine(
    (value) => value.content.length > 0 || value.media.length > 0 || value.pollOptions.length > 0,
    { message: 'Content, media, or poll is required' },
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
