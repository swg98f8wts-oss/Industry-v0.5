import { readdir, readFile, stat } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import postgres from 'postgres'

const dbUrl = process.env.SUPABASE_DB_URL

if (!dbUrl) {
  console.error('Missing SUPABASE_DB_URL')
  process.exit(1)
}

const rootDir = process.cwd()
const migrationsDir = path.join(rootDir, 'supabase', 'migrations')
const seedPath = path.join(rootDir, 'supabase', 'seed.sql')

const createSqlClient = () =>
  postgres(dbUrl, {
    max: 1,
    prepare: false,
    connect_timeout: 30,
    idle_timeout: 5,
  })

const withSqlClient = async (callback) => {
  const sql = createSqlClient()
  try {
    return await callback(sql)
  } finally {
    await sql.end({ timeout: 1 }).catch(() => {})
  }
}

const runQuery = (statement) => withSqlClient((sql) => sql.unsafe(statement))

const CHILD_SQL_RUNNER = `
import postgres from 'postgres'
const sql = postgres(process.env.SUPABASE_DB_URL, {
  max: 1,
  prepare: false,
  connect_timeout: 30,
  idle_timeout: 5,
})
try {
  await sql.unsafe(process.env.SQL_STATEMENT ?? '')
} finally {
  await sql.end({ timeout: 1 }).catch(() => {})
}
`

const quoteLiteral = (value) => `'${value.replace(/'/g, "''")}'`

const runUnsafe = (statement) => {
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', CHILD_SQL_RUNNER], {
    cwd: rootDir,
    env: {
      ...process.env,
      SUPABASE_DB_URL: dbUrl,
      SQL_STATEMENT: statement,
    },
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  })

  if (result.stdout) process.stdout.write(result.stdout)
  if (result.stderr) process.stderr.write(result.stderr)

  if (result.status !== 0) {
    throw new Error(`SQL statement failed with exit code ${result.status ?? 'unknown'}`)
  }
}

const insertMigrationRecord = (version, fileName) =>
  runUnsafe(
    `insert into supabase_migrations.schema_migrations (version, statements, name)
     values (${quoteLiteral(version)}, ARRAY[]::text[], ${quoteLiteral(fileName)})
     on conflict (version) do nothing`,
  )

const splitSqlStatements = (sqlText) => {
  const statements = []
  let current = ''
  let inSingleQuote = false
  let inDoubleQuote = false

  for (let index = 0; index < sqlText.length; index += 1) {
    const char = sqlText[index]
    const nextChar = sqlText[index + 1]

    current += char

    if (char === "'" && !inDoubleQuote) {
      if (inSingleQuote && nextChar === "'") {
        current += nextChar
        index += 1
        continue
      }

      inSingleQuote = !inSingleQuote
      continue
    }

    if (char === '"' && !inSingleQuote) {
      inDoubleQuote = !inDoubleQuote
      continue
    }

    if (char === ';' && !inSingleQuote && !inDoubleQuote) {
      const statement = current.trim()
      if (statement) {
        statements.push(statement)
      }
      current = ''
    }
  }

  const tail = current.trim()
  if (tail) {
    statements.push(tail)
  }

  return statements
}

const shouldSkipStatement = (statement) => {
  const normalized = statement.trim().toLowerCase()
  return normalized === 'create extension if not exists "pgcrypto";'
    || normalized === 'create extension if not exists "pgcrypto"'
}

const summarizeStatement = (statement) =>
  statement
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100)

const ensureMigrationTable = async () => {
  await runUnsafe('create schema if not exists supabase_migrations')
  await runUnsafe(
    'create table if not exists supabase_migrations.schema_migrations (version text not null primary key)',
  )
  await runUnsafe(
    'alter table supabase_migrations.schema_migrations add column if not exists statements text[]',
  )
  await runUnsafe(
    'alter table supabase_migrations.schema_migrations add column if not exists name text',
  )
}

const loadAppliedVersions = async () => {
  try {
    return await runQuery('select version from supabase_migrations.schema_migrations order by version')
  } catch (error) {
    const code = error?.code
    if (code !== '42P01' && code !== '3F000') {
      throw error
    }

    await ensureMigrationTable()
    return await runQuery('select version from supabase_migrations.schema_migrations order by version')
  }
}

const listMigrationFiles = async () => {
  const entries = await readdir(migrationsDir, { withFileTypes: true })
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.sql'))
    .map((entry) => entry.name)
    .sort()
}

const parseMigrationFileName = (fileName) => {
  const versionMatch = fileName.match(/^(\d{14})_(.+)\.sql$/i)
  if (!versionMatch) {
    throw new Error(`Unsupported migration filename format: ${fileName}`)
  }

  return {
    version: versionMatch[1],
    fileName,
  }
}

const appliedRows = await loadAppliedVersions()
const appliedVersions = new Set(appliedRows.map((row) => row.version))
const migrationFiles = await listMigrationFiles()

for (const fileName of migrationFiles) {
  const { version } = parseMigrationFileName(fileName)
  if (appliedVersions.has(version)) {
    continue
  }

  const filePath = path.join(migrationsDir, fileName)
  const sqlText = (await readFile(filePath, 'utf8')).trim()

  if (sqlText) {
    console.log(`Applying migration ${fileName}...`)
    const statements = splitSqlStatements(sqlText)
    for (const statement of statements) {
      if (shouldSkipStatement(statement)) {
        continue
      }
      console.log(`  -> ${summarizeStatement(statement)}`)
      await runUnsafe(statement)
      console.log('  <- ok')
    }
  }

  console.log(`Recording migration ${fileName}...`)
  await insertMigrationRecord(version, fileName)
}

try {
  const seedStats = await stat(seedPath)
  if (seedStats.isFile()) {
    const seedText = (await readFile(seedPath, 'utf8')).trim()
    if (seedText) {
      console.log('Applying seed.sql...')
      const statements = splitSqlStatements(seedText)
      for (const statement of statements) {
        if (shouldSkipStatement(statement)) {
          continue
        }
        console.log(`  -> ${summarizeStatement(statement)}`)
        await runUnsafe(statement)
        console.log('  <- ok')
      }
    }
  }
} catch {
  // Seed is optional for the test DB bootstrap.
}

console.log('Remote Supabase test DB bootstrap completed.')
