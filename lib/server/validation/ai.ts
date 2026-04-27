import { z } from 'zod'
import {
  SHARE_INSIGHT_TEXT_MAX_LENGTH,
  SHARE_INSIGHT_URL_MAX_LENGTH,
} from '@/lib/ai/share-insight'
import {
  FACT_CHECK_POST_ID_MAX_LENGTH,
  FACT_CHECK_TEXT_MAX_LENGTH,
} from '@/lib/ai/fact-check'

export const shareInsightRequestSchema = z.object({
  text: z.string().max(SHARE_INSIGHT_TEXT_MAX_LENGTH).optional().nullable(),
  url: z.string().max(SHARE_INSIGHT_URL_MAX_LENGTH).optional().nullable(),
  locale: z.enum(['en', 'ru']).optional(),
})

export const factCheckRequestSchema = z.object({
  postId: z.string().max(FACT_CHECK_POST_ID_MAX_LENGTH).optional().nullable(),
  text: z.string().max(FACT_CHECK_TEXT_MAX_LENGTH),
  locale: z.enum(['en', 'ru']).optional(),
})
