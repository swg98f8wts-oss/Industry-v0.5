import { promises as fs } from 'node:fs'
import path from 'node:path'

const DEFAULT_CONFIG_PATH = path.resolve(process.cwd(), 'scripts', 'personas.config.json')
const DEFAULT_ENV_FILES = ['.env.local', '.env.personas.local']

export async function loadPersonasConfig(configPath = DEFAULT_CONFIG_PATH) {
  const text = await fs.readFile(configPath, 'utf8')
  const parsed = JSON.parse(text)

  if (!Array.isArray(parsed?.personas) || parsed.personas.length === 0) {
    throw new Error(`Invalid personas config at ${configPath}`)
  }

  return parsed
}

export function getPersona(config, personaId) {
  return config.personas.find((persona) => persona.id === personaId) ?? null
}

export async function loadLocalEnvFiles({
  cwd = process.cwd(),
  files = DEFAULT_ENV_FILES,
} = {}) {
  for (const file of files) {
    const fullPath = path.resolve(cwd, file)
    let text = ''

    try {
      text = await fs.readFile(fullPath, 'utf8')
    } catch {
      continue
    }

    for (const rawLine of text.split('\n')) {
      const line = rawLine.trim()
      if (!line || line.startsWith('#')) {
        continue
      }

      const separatorIndex = line.indexOf('=')
      if (separatorIndex <= 0) {
        continue
      }

      const key = line.slice(0, separatorIndex).trim()
      let value = line.slice(separatorIndex + 1).trim()

      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1)
      }

      process.env[key] = value
    }
  }
}

export function parseArgs(argv) {
  const args = {}

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]

    if (!token.startsWith('--')) {
      continue
    }

    const key = token.slice(2)
    const next = argv[index + 1]

    if (!next || next.startsWith('--')) {
      args[key] = 'true'
      continue
    }

    args[key] = next
    index += 1
  }

  return args
}

export function normalizeTags(rawValue) {
  if (!rawValue) {
    return []
  }

  return String(rawValue)
    .split(',')
    .map((value) => value.trim().replace(/^#/, '').toLowerCase())
    .filter(Boolean)
}

export function inferMimeType(filePath) {
  const extension = path.extname(filePath).toLowerCase()

  switch (extension) {
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.png':
      return 'image/png'
    case '.gif':
      return 'image/gif'
    case '.webp':
      return 'image/webp'
    default:
      return null
  }
}

export function getPersonaCredentials(persona) {
  const email = process.env[persona.emailEnv]
  const password = process.env[persona.passwordEnv]

  if (!email || !password) {
    throw new Error(
      `Missing credentials for ${persona.id}. Expected ${persona.emailEnv} and ${persona.passwordEnv}.`,
    )
  }

  return { email, password }
}

export function getBaseUrl(args) {
  const baseUrl = (
    args['base-url']
    || process.env.APP_BASE_URL
    || process.env.AUTH_URL
    || process.env.NEXTAUTH_URL
    || ''
  ).trim()

  if (!baseUrl) {
    throw new Error('Missing APP_BASE_URL or --base-url')
  }

  return baseUrl
}

export function buildDryRunSummary({
  persona,
  baseUrl,
  content,
  tags,
  imageUrl,
  imageFile,
}) {
  return {
    persona: persona.id,
    username: persona.username,
    displayName: persona.displayName,
    baseUrl,
    contentLength: content.length,
    tags,
    hasImageUrl: Boolean(imageUrl),
    hasImageFile: Boolean(imageFile),
  }
}
