import postgres from 'postgres'

const dbUrl = process.env.SUPABASE_DB_URL
const encodedStatement = process.env.SQL_STATEMENT_BASE64

if (!dbUrl) {
  console.error('Missing SUPABASE_DB_URL')
  process.exit(1)
}

if (!encodedStatement) {
  console.error('Missing SQL_STATEMENT_BASE64')
  process.exit(1)
}

const statement = Buffer.from(encodedStatement, 'base64').toString('utf8')
const sql = postgres(dbUrl, {
  max: 1,
  prepare: false,
  connect_timeout: 30,
  idle_timeout: 5,
})

try {
  await sql.unsafe(statement)
} finally {
  await sql.end({ timeout: 1 }).catch(() => {})
}
