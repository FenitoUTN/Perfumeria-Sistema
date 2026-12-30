#!/usr/bin/env bash
set -euo pipefail
umask 077

if [[ "$#" -ne 1 ]]; then
  printf 'Uso: bash scripts/backup.sh /ruta/de/respaldo\n' >&2
  exit 2
fi

command -v supabase >/dev/null
mkdir -p -- "$1"
destination=$(cd -- "$1" && pwd)
stage=$(mktemp -d "${destination}/.perfumeria-XXXXXX")
trap 'rm -rf -- "$stage"' EXIT

supabase db dump --linked --role-only --file "$stage/roles.sql"
supabase db dump --linked --file "$stage/schema.sql"
supabase db dump --linked --data-only --use-copy \
  --exclude storage.buckets_vectors --exclude storage.vector_indexes --file "$stage/data.sql"

for file in roles.sql schema.sql data.sql; do
  if [[ ! -s "$stage/$file" ]]; then
    printf 'El volcado no generó %s.\n' "$file" >&2
    exit 1
  fi
done

stamp=$(date -u +%Y%m%dT%H%M%SZ)
suffix=${stage##*-}
archive="${destination}/perfumeria-${stamp}-${suffix}.tar.gz"
tar -czf "$stage/backup.tar.gz" -C "$stage" roles.sql schema.sql data.sql
mv -- "$stage/backup.tar.gz" "$archive"
printf '%s\n' "$archive"
