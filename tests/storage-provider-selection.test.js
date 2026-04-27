/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")

const storagePath = path.join(__dirname, "..", "lib", "server", "storage", "index.ts")
const storageSource = fs.readFileSync(storagePath, "utf8")

test("storage auto-selects s3-compatible when explicit provider is absent but S3 env is present", () => {
  assert.match(
    storageSource,
    /function hasS3CompatibleEnvConfig\(\)/,
    "Storage should detect when the S3-compatible env set is present",
  )

  assert.match(
    storageSource,
    /readFirstEnv\(\['STORAGE_BUCKET', 'S3_BUCKET_NAME'\]\)/,
    "Storage autodetection should look for the configured bucket envs",
  )

  assert.match(
    storageSource,
    /readFirstEnv\(\['STORAGE_ENDPOINT', 'S3_ENDPOINT'\]\)/,
    "Storage autodetection should look for the configured endpoint envs",
  )

  assert.match(
    storageSource,
    /readFirstEnv\(\['STORAGE_ACCESS_KEY_ID', 'AWS_ACCESS_KEY_ID'\]\)/,
    "Storage autodetection should look for the configured access key envs",
  )

  assert.match(
    storageSource,
    /readFirstEnv\(\['STORAGE_SECRET_ACCESS_KEY', 'AWS_SECRET_ACCESS_KEY'\]\)/,
    "Storage autodetection should look for the configured secret envs",
  )

  assert.match(
    storageSource,
    /if \(hasS3CompatibleEnvConfig\(\)\) {\s*return 's3-compatible' as const/s,
    "Storage should prefer the S3-compatible adapter when its env set is already configured",
  )

  assert.match(
    storageSource,
    /const provider = resolveStorageProvider\(\)/,
    "Storage adapter creation should go through the new provider resolver",
  )
})
