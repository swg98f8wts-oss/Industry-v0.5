import { readFile } from 'node:fs/promises'
import postgres from 'postgres'

const envFile = process.argv[2] ?? '.env.local'

const envText = await readFile(envFile, 'utf8')
const dbUrl = envText
  .split('\n')
  .map((line) => line.trim())
  .find((line) => line.startsWith('SUPABASE_DB_URL='))
  ?.slice('SUPABASE_DB_URL='.length)

if (!dbUrl) {
  console.error(`Missing SUPABASE_DB_URL in ${envFile}`)
  process.exit(1)
}

const sql = postgres(dbUrl, {
  max: 1,
  prepare: false,
  connect_timeout: 10,
  idle_timeout: 5,
})

try {
  const tables = await sql.unsafe(
    "select tablename from pg_tables where schemaname = 'public' order by tablename",
  )
  const users = await sql.unsafe('select count(*)::int as count from users')
  const posts = await sql.unsafe('select count(*)::int as count from posts')

  console.log(JSON.stringify({
    dbUrl,
    tables: tables.map((row) => row.tablename),
    users: users[0]?.count ?? null,
    posts: posts[0]?.count ?? null,
  }, null, 2))
} finally {
  await sql.end({ timeout: 1 }).catch(() => {})
}
