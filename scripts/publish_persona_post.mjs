import { promises as fs } from 'node:fs'
import path from 'node:path'
import {
  buildDryRunSummary,
  getBaseUrl,
  getPersona,
  getPersonaCredentials,
  inferMimeType,
  loadLocalEnvFiles,
  loadPersonasConfig,
  normalizeTags,
  parseArgs,
} from './persona-automation-lib.mjs'

function printUsage() {
  console.log(`Usage:
  node scripts/publish_persona_post.mjs --persona <persona-id> --content-file <path> [--image-file <path>] [--tags a,b] [--dry-run]
  node scripts/publish_persona_post.mjs --persona <persona-id> --content "<text>" [--image-url <url>] [--tags a,b]
`)
}

async function readContent(args) {
  if (args['content-file']) {
    return (await fs.readFile(path.resolve(process.cwd(), args['content-file']), 'utf8')).trim()
  }

  if (args.content) {
    return String(args.content).trim()
  }

  throw new Error('Provide --content or --content-file')
}

function collectCookieHeader(response) {
  if (typeof response.headers.getSetCookie === 'function') {
    const cookies = response.headers.getSetCookie()
    if (cookies.length > 0) {
      return cookies.map((item) => item.split(';')[0]).join('; ')
    }
  }

  const raw = response.headers.get('set-cookie')
  if (!raw) {
    throw new Error('Login response did not include Set-Cookie')
  }

  return raw.split(';')[0]
}

async function uploadImage({
  baseUrl,
  cookieHeader,
  imageFile,
}) {
  const buffer = await fs.readFile(path.resolve(process.cwd(), imageFile))
  const fileName = path.basename(imageFile)
  const mimeType = inferMimeType(fileName)

  if (!mimeType) {
    throw new Error(`Unsupported image type for ${imageFile}`)
  }

  const formData = new FormData()
  formData.set('scope', 'posts')
  formData.set('file', new Blob([buffer], { type: mimeType }), fileName)

  const response = await fetch(`${baseUrl}/api/upload`, {
    method: 'POST',
    headers: {
      cookie: cookieHeader,
    },
    body: formData,
  })

  const payload = await response.json().catch(() => null)
  if (!response.ok || !payload?.url) {
    throw new Error(`Upload failed (${response.status}): ${JSON.stringify(payload)}`)
  }

  return String(payload.url)
}

async function main() {
  const args = parseArgs(process.argv.slice(2))

  if (args.help === 'true' || args.h === 'true') {
    printUsage()
    return
  }

  await loadLocalEnvFiles()

  const personaId = args.persona
  if (!personaId) {
    throw new Error('Missing --persona')
  }

  const config = await loadPersonasConfig()
  const persona = getPersona(config, personaId)
  if (!persona) {
    throw new Error(`Unknown persona: ${personaId}`)
  }

  const { email, password } = getPersonaCredentials(persona)
  const baseUrl = getBaseUrl(args)
  const content = await readContent(args)
  const minChars = Number(persona.postLength?.minChars ?? 1)
  const maxChars = Number(persona.postLength?.maxChars ?? 1000)

  if (content.length < minChars || content.length > maxChars) {
    throw new Error(
      `Content length ${content.length} is outside persona range ${minChars}-${maxChars} for ${persona.id}`,
    )
  }

  const tags = normalizeTags(args.tags)
  const imageUrlFromArgs = args['image-url'] ? String(args['image-url']).trim() : null
  const imageFile = args['image-file'] ? String(args['image-file']).trim() : null

  if (args['dry-run'] === 'true') {
    console.log(JSON.stringify(buildDryRunSummary({
      persona,
      baseUrl,
      content,
      tags,
      imageUrl: imageUrlFromArgs,
      imageFile,
    }), null, 2))
    return
  }

  const loginResponse = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email,
      password,
    }),
  })

  const loginPayload = await loginResponse.json().catch(() => null)
  if (!loginResponse.ok) {
    throw new Error(`Login failed (${loginResponse.status}): ${JSON.stringify(loginPayload)}`)
  }

  const cookieHeader = collectCookieHeader(loginResponse)
  const resolvedImageUrl = imageFile
    ? await uploadImage({
        baseUrl,
        cookieHeader,
        imageFile,
      })
    : imageUrlFromArgs

  const postResponse = await fetch(`${baseUrl}/api/posts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      cookie: cookieHeader,
    },
    body: JSON.stringify({
      content,
      imageUrl: resolvedImageUrl ?? null,
      tags,
    }),
  })

  const postPayload = await postResponse.json().catch(() => null)
  if (!postResponse.ok) {
    throw new Error(`Post create failed (${postResponse.status}): ${JSON.stringify(postPayload)}`)
  }

  console.log(JSON.stringify({
    ok: true,
    persona: persona.id,
    username: persona.username,
    postId: postPayload?.post?.id ?? null,
    imageUrl: resolvedImageUrl ?? null,
  }, null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
