const normalizeEnvValue = (value: string | undefined) => {
  const trimmed = value?.trim()
  return trimmed && trimmed.length > 0 ? trimmed : undefined
}

export function readEnv(key: string) {
  return normalizeEnvValue(process.env[key])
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
