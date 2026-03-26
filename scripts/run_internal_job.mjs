const targetPath = process.argv[2]

if (!targetPath) {
  console.error('Usage: node scripts/run_internal_job.mjs /api/internal/<path>')
  process.exit(1)
}

const baseUrl = (
  process.env.APP_BASE_URL
  || process.env.AUTH_URL
  || 'http://localhost:3000'
).replace(/\/$/, '')
const secret = process.env.INTERNAL_API_SECRET || process.env.FEED_RECOMPUTE_SECRET

if (!secret) {
  console.error('Missing INTERNAL_API_SECRET or FEED_RECOMPUTE_SECRET')
  process.exit(1)
}

const response = await fetch(`${baseUrl}${targetPath}`, {
  headers: {
    Authorization: `Bearer ${secret}`,
  },
})

const body = await response.text()
process.stdout.write(body.endsWith('\n') ? body : `${body}\n`)

if (!response.ok) {
  process.exit(1)
}

