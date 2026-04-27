import { z } from "zod"

import {
  getValidationErrorMessage,
  normalizeTextBlock,
  optionalNullableUrlSchema,
} from "@/lib/server/validation/common"

const communityNameSchema = z
  .string()
  .transform(normalizeTextBlock)
  .refine((value) => value.length >= 3, "Community name must be at least 3 characters")
  .refine((value) => value.length <= 48, "Community name must be 48 characters or fewer")

const communityDescriptionSchema = z
  .union([z.string(), z.undefined(), z.null()])
  .transform((value) => (typeof value === "string" ? normalizeTextBlock(value) : ""))
  .refine((value) => value.length <= 280, "Description must be 280 characters or fewer")

export const communityVisibilitySchema = z.enum(["public", "restricted", "private"])

export const createCommunityPayloadSchema = z.object({
  name: communityNameSchema,
  description: communityDescriptionSchema,
  visibility: communityVisibilitySchema,
  bannerUrl: optionalNullableUrlSchema("Banner URL"),
}).strip()

export const updateCommunityPayloadSchema = z.object({
  name: communityNameSchema.optional(),
  description: communityDescriptionSchema.optional(),
  visibility: communityVisibilitySchema.optional(),
  bannerUrl: optionalNullableUrlSchema("Banner URL"),
}).strip().refine(
  (value) => Object.keys(value).length > 0,
  { message: "At least one community field is required" },
)

export const resolveCommunityRequestPayloadSchema = z.object({
  userId: z.string().uuid("Invalid user id"),
  action: z.enum(["approve", "decline"]),
}).strip()

export const communityMemberRoleSchema = z.enum(["member", "moderator"])

export const updateCommunityMemberRolePayloadSchema = z.object({
  userId: z.string().uuid("Invalid user id"),
  role: communityMemberRoleSchema,
}).strip()

export function getCommunityValidationErrorMessage(error: z.ZodError) {
  return getValidationErrorMessage(error)
}
