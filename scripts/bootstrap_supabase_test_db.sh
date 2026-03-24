#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
MIGRATIONS_DIR="$ROOT_DIR/supabase/migrations"
SEED_FILE="$ROOT_DIR/supabase/seed.sql"

if [[ -z "${SUPABASE_DB_URL:-}" ]]; then
  echo "Missing SUPABASE_DB_URL" >&2
  exit 1
fi

for file in "$MIGRATIONS_DIR"/*.sql; do
  file_name="$(basename "$file")"
  version="${file_name%.sql}"
  echo "Applying migration $file_name..."

  while IFS= read -r encoded_statement; do
    [[ -z "$encoded_statement" ]] && continue
    SQL_STATEMENT_BASE64="$encoded_statement" \
      SUPABASE_DB_URL="$SUPABASE_DB_URL" \
      node "$ROOT_DIR/scripts/run_sql_statement.mjs"
  done < <(node "$ROOT_DIR/scripts/list_sql_statements.mjs" "$file")

  MIGRATION_VERSION="$version" \
    MIGRATION_NAME="$file_name" \
    SUPABASE_DB_URL="$SUPABASE_DB_URL" \
    node "$ROOT_DIR/scripts/record_supabase_migration.mjs"
done

if [[ -f "$SEED_FILE" ]] && [[ -s "$SEED_FILE" ]]; then
  echo "Applying seed.sql..."
  while IFS= read -r encoded_statement; do
    [[ -z "$encoded_statement" ]] && continue
    SQL_STATEMENT_BASE64="$encoded_statement" \
      SUPABASE_DB_URL="$SUPABASE_DB_URL" \
      node "$ROOT_DIR/scripts/run_sql_statement.mjs"
  done < <(node "$ROOT_DIR/scripts/list_sql_statements.mjs" "$SEED_FILE")
fi

echo "Remote Supabase test DB bootstrap completed."
