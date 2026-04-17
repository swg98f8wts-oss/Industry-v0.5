import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { getPersona, loadPersonasConfig } from '../scripts/persona-automation-lib.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

test('persona config exposes the four editorial accounts', async () => {
  const configPath = path.join(__dirname, '..', 'scripts', 'personas.config.json')
  const config = await loadPersonasConfig(configPath)

  assert.equal(config.personas.length, 4)
  assert.deepEqual(
    config.personas.map((persona) => persona.id).sort(),
    ['industry.business', 'industry.memes', 'industry.news', 'industry.techno'],
  )
})

test('industry.news persona has bounded length and whitelisted domains', async () => {
  const configPath = path.join(__dirname, '..', 'scripts', 'personas.config.json')
  const config = await loadPersonasConfig(configPath)
  const persona = getPersona(config, 'industry.news')

  assert.ok(persona, 'industry.news persona should exist')
  assert.ok(Array.isArray(persona.allowedDomains) && persona.allowedDomains.length > 0)
  assert.ok(persona.postLength.minChars >= 1)
  assert.ok(persona.postLength.maxChars <= 1000)
  assert.match(persona.emailEnv, /^PERSONA_/)
  assert.match(persona.passwordEnv, /^PERSONA_/)
})

test('industry.business persona forbids meme-style posting', async () => {
  const configPath = path.join(__dirname, '..', 'scripts', 'personas.config.json')
  const config = await loadPersonasConfig(configPath)
  const persona = getPersona(config, 'industry.business')

  assert.ok(persona, 'industry.business persona should exist')
  assert.ok(Array.isArray(persona.forbiddenStoryThemes))
  assert.ok(
    persona.forbiddenStoryThemes.some((theme) => /meme/i.test(theme)),
    'industry.business should explicitly block meme-like topics',
  )
})
