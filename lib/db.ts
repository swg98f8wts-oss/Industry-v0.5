import postgres from 'postgres'

const connectionString = process.env.SUPABASE_DB_URL || process.env.DATABASE_URL

if (!connectionString) {
  throw new Error('Missing SUPABASE_DB_URL or DATABASE_URL')
}

export const sql = postgres(connectionString, {
  ssl: 'require',
  max: 1,
  idle_timeout: 20,
  connect_timeout: 10,
})
