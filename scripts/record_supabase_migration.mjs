import postgres from 'postgres'

const dbUrl = process.env.SUPABASE_DB_URL
const version = process.env.MIGRATION_VERSION
const name = process.env.MIGRATION_NAME

if (!dbUrl) {
  console.error('Missing SUPABASE_DB_URL')
  process.exit(1)
}

if (!version || !name) {
  console.error('Missing migration metadata')
  process.exit(1)
}

const sql = postgres(dbUrl, {
  max: 1,
  prepare: false,
  connect_timeout: 30,
  idle_timeout: 5,
})

try {
  await sql.unsafe('create schema if not exists supabase_migrations')
  await sql.unsafe(
    'create table if not exists supabase_migrations.schema_migrations (version text not null primary key)',
  )
  await sql.unsafe(
    'alter table supabase_migrations.schema_migrations add column if not exists statements text[]',
  )
  await sql.unsafe(
    'alter table supabase_migrations.schema_migrations add column if not exists name text',
  )
  await sql`
    insert into supabase_migrations.schema_migrations (version, statements, name)
    values (${version}, ARRAY[]::text[], ${name})
    on conflict (version) do nothing
  `
} finally {
  await sql.end({ timeout: 1 }).catch(() => {})
}
