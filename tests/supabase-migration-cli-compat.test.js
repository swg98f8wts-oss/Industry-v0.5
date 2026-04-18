/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")

const migrationsDir = path.join(__dirname, "..", "supabase", "migrations")
const bootstrapShellPath = path.join(__dirname, "..", "scripts", "bootstrap_supabase_test_db.sh")
const bootstrapScriptPath = path.join(__dirname, "..", "scripts", "bootstrap_supabase_test_db.mjs")

test("supabase migrations use standard CLI-compatible timestamp prefixes", () => {
  const files = fs.readdirSync(migrationsDir).filter((name) => name.endsWith(".sql")).sort()
  const invalid = files.filter((name) => !/^\d{14}_.+\.sql$/i.test(name))

  assert.deepEqual(
    invalid,
    [],
    "Every migration file should use a 14-digit timestamp prefix so Supabase CLI can match local files to remote history",
  )
})

test("supabase bootstrap scripts record only the numeric migration version", () => {
  const bootstrapShellSource = fs.readFileSync(bootstrapShellPath, "utf8")
  const bootstrapScriptSource = fs.readFileSync(bootstrapScriptPath, "utf8")

  assert.match(
    bootstrapShellSource,
    /version="\$\{file_name%%_\*\}"/,
    "Shell bootstrap should record the numeric migration version parsed from the filename",
  )

  assert.match(
    bootstrapScriptSource,
    /const versionMatch = fileName\.match\(/,
    "Node bootstrap should parse the numeric migration version from the filename",
  )

  assert.doesNotMatch(
    bootstrapScriptSource,
    /const version = fileName\.replace\(\/\\\.sql\$\/i, ''\)/,
    "Bootstrap should not record the full file stem as the migration version",
  )
})
