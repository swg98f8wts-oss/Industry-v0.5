const normalizeEnvValue = (value: string | undefined) => {
  const trimmed = value?.trim()
  return trimmed && trimmed.length > 0 ? trimmed : undefined
}

export function readEnv(key: string) {
  return normalizeEnvValue(process.env[key])
}

export function readBooleanEnv(key: string, fallback = false) {
  const value = readEnv(key)
  if (!value) {
    return fallback
  }

  switch (value.toLowerCase()) {
    case '1':
    case 'true':
    case 'yes':
    case 'on':
      return true
    case '0':
    case 'false':
    case 'no':
    case 'off':
      return false
    default:
      throw new Error(`Invalid boolean ${key}: ${value}`)
  }
}

export function readIntegerEnv(key: string, fallback?: number) {
  const value = readEnv(key)
  if (!value) {
    return fallback
  }

  const parsed = Number.parseInt(value, 10)
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid integer ${key}: ${value}`)
  }

  return parsed
}

export function readFloatEnv(key: string, fallback?: number) {
  const value = readEnv(key)
  if (!value) {
    return fallback
  }

  const parsed = Number.parseFloat(value)
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid float ${key}: ${value}`)
  }

  return parsed
}

export function readFirstEnv(keys: string[]) {
  for (const key of keys) {
    const value = readEnv(key)
    if (value) {
      return value
    }
  }

  return undefined
}

export function requireFirstEnv(keys: string[], errorMessage: string) {
  const value = readFirstEnv(keys)
  if (!value) {
    throw new Error(errorMessage)
  }

  return value
}

export function resolveProvider<T extends string>(
  key: string,
  supported: readonly T[],
  fallback: T,
): T {
  const rawValue = readEnv(key)
  if (!rawValue) {
    return fallback
  }

  const value = rawValue.toLowerCase() as T
  if (supported.includes(value)) {
    return value
  }

  throw new Error(`Unsupported ${key}: ${rawValue}`)
}
