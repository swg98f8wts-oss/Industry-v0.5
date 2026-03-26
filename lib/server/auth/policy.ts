export const USERNAME_MIN_LENGTH = 3
export const USERNAME_MAX_LENGTH = 30
export const USERNAME_REGEX = /^[a-z0-9_]{3,30}$/
export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_COMPLEXITY_REGEX = /^(?=.*[A-Za-z])(?=.*\d).+$/
export const FAILED_LOGIN_MAX_ATTEMPTS = 5
export const FAILED_LOGIN_WINDOW_SECONDS = 15 * 60

export function getPasswordPolicyMessage() {
  return `Password must be at least ${PASSWORD_MIN_LENGTH} characters and include both letters and numbers`
}

export function isStrongPassword(value: string) {
  return value.length >= PASSWORD_MIN_LENGTH && PASSWORD_COMPLEXITY_REGEX.test(value)
}
