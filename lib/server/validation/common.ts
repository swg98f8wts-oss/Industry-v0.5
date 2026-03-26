import { z } from 'zod'
import {
  getPasswordPolicyMessage,
  isStrongPassword,
  PASSWORD_MIN_LENGTH,
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  USERNAME_REGEX,
} from '@/lib/server/auth/policy'
import { normalizePersistedMediaUrl } from '@/lib/media-url'

export function normalizeEmail(value: string) {
  return value.trim().toLowerCase()
}

export function normalizeUsername(value: string) {
  return value.trim().toLowerCase()
}

export function normalizeDisplayName(value: string) {
  return value.trim().replace(/\s+/g, ' ')
}

export function normalizeTextBlock(value: string) {
  return value.replace(/\r\n?/g, '\n').trim()
}

export const emailSchema = z
  .string()
  .trim()
  .min(1, 'Email is required')
  .email('Invalid email address')
  .transform(normalizeEmail)

export const usernameSchema = z
  .string()
  .trim()
  .min(USERNAME_MIN_LENGTH, `Username must be between ${USERNAME_MIN_LENGTH} and ${USERNAME_MAX_LENGTH} characters`)
  .max(USERNAME_MAX_LENGTH, `Username must be between ${USERNAME_MIN_LENGTH} and ${USERNAME_MAX_LENGTH} characters`)
  .transform(normalizeUsername)
  .refine((value) => USERNAME_REGEX.test(value), 'Username may contain only lowercase letters, numbers, and underscores')

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, 'Display name is required')
  .max(80, 'Display name must be 80 characters or fewer')
  .transform(normalizeDisplayName)

export const requiredPasswordSchema = z
  .string()
  .min(1, 'Password is required')
  .max(200, 'Password is too long')

export const strongPasswordSchema = requiredPasswordSchema
  .min(PASSWORD_MIN_LENGTH, getPasswordPolicyMessage())
  .refine((value) => isStrongPassword(value), getPasswordPolicyMessage())

export function optionalNullableUrlSchema(fieldName: string) {
  return z.union([
    z.string().trim().max(2048, `${fieldName} is too long`),
    z.null(),
    z.undefined(),
  ]).transform((value) => {
    if (value === undefined) {
      return undefined
    }

    if (value === null) {
      return null
    }

    const normalized = value.trim()
    return normalized.length > 0 ? normalized : null
  }).refine(
    (value) => value === undefined || value === null || normalizePersistedMediaUrl(value) !== null,
    `${fieldName} must be a valid http or https URL`,
  ).transform((value) => {
    if (value === undefined || value === null) {
      return value
    }

    return normalizePersistedMediaUrl(value)
  })
}

export function optionalTrimmedStringSchema(fieldName: string, maxLength: number) {
  return z
    .union([
      z.string().max(maxLength, `${fieldName} must be ${maxLength} characters or fewer`),
      z.undefined(),
    ])
    .transform((value) => (typeof value === 'string' ? value.trim() : undefined))
}

export function getValidationErrorMessage(error: z.ZodError) {
  return error.issues[0]?.message ?? 'Invalid request payload'
}
