#!/usr/bin/env bash
set -euo pipefail

SUPABASE_URL="${SUPABASE_URL:?missing SUPABASE_URL}"
SUPABASE_SERVICE_ROLE_KEY="${SUPABASE_SERVICE_ROLE_KEY:?missing SUPABASE_SERVICE_ROLE_KEY}"

SQL_FILE="$(dirname "$0")/purge_supabase.sql"
SQL="$(cat "$SQL_FILE" | tr '\n' ' ' | sed "s/'/''/g")"

curl -s -X POST "${SUPABASE_URL}/rest/v1/rpc/exec_sql" \
  -H "apikey: ${SUPABASE_SERVICE_ROLE_KEY}" \
  -H "Authorization: Bearer ${SUPABASE_SERVICE_ROLE_KEY}" \
  -H "Content-Type: application/json" \
  -d "{\"sql\": \"${SQL}\"}" \
  --fail \
  --max-time 120
