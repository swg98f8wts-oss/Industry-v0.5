import { z } from 'zod'
import {
  displayNameSchema,
  emailSchema,
  getValidationErrorMessage,
  requiredPasswordSchema,
  strongPasswordSchema,
  usernameSchema,
} from '@/lib/server/validation/common'

export const loginPayloadSchema = z.object({
  email: emailSchema,
  password: requiredPasswordSchema,
}).strip()

export const mobileGoogleLoginPayloadSchema = z.object({
  idToken: z.string().trim().min(1, 'Google ID token is required'),
  platform: z.enum(['android', 'ios']),
}).strip()

export const mobileVkLoginPayloadSchema = z.object({
  code: z.string().trim().min(1, 'VK authorization code is required'),
  codeVerifier: z.string().trim().min(43, 'VK code verifier is invalid').max(128, 'VK code verifier is invalid'),
  deviceId: z.string().trim().min(1, 'VK device identifier is required'),
  redirectUri: z.string().trim().min(1, 'VK redirect URI is required'),
  state: z.string().trim().min(1, 'VK auth state is required'),
}).strip()

export const registerPayloadSchema = z.object({
  username: usernameSchema,
  displayName: displayNameSchema,
  email: emailSchema,
  password: strongPasswordSchema,
}).strip()

export const updateEmailPayloadSchema = z.object({
  currentPassword: requiredPasswordSchema,
  email: emailSchema,
}).strip()

export const updatePasswordPayloadSchema = z.object({
  currentPassword: requiredPasswordSchema,
  newPassword: strongPasswordSchema,
}).strip().refine(
  (value) => value.currentPassword !== value.newPassword,
  {
    message: 'New password must be different from the current password',
    path: ['newPassword'],
  },
)

export const verifyEmailCodePayloadSchema = z.object({
  email: emailSchema,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit code'),
}).strip()

export const resendEmailCodePayloadSchema = z.object({
  email: emailSchema,
}).strip()

export const verifyAccountSecurityCodePayloadSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit code'),
}).strip()

export function getAuthValidationErrorMessage(error: z.ZodError) {
  return getValidationErrorMessage(error)
}
