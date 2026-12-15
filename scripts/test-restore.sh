#!/usr/bin/env bash
# Restaura o dump mais recente em um banco temporário e valida, sem tocar em
# produção. Use depois de cada mudança de PostgreSQL/imagem.
#
# Uso: scripts/test-restore.sh [dump]
set -Eeuo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

log() { printf '\033[1;34m[test-restore]\033[0m %s\n' "$*"; }
die() { printf '\033[1;31m[test-restore]\033[0m %s\n' "$*" >&2; exit 1; }

[ -f .env ] || die ".env não existe."
set -a
# shellcheck disable=SC1091
. <(tr -d '\r' < ./.env)
set +a

DUMP="${1:-}"
if [ -z "$DUMP" ]; then
  DUMP="$(ls -1t backups/postgres-*.dump 2>/dev/null | head -n 1 || true)"
fi
[ -n "$DUMP" ] && [ -f "$DUMP" ] || die "nenhum dump encontrado em backups/."
DUMP="$(cd "$(dirname "$DUMP")" && pwd)/$(basename "$DUMP")"

TEST_DB="faro_restore_test"
log "dump: $DUMP"
log "banco temporário: $TEST_DB"

cleanup() {
  docker compose exec -T postgres dropdb -U "$POSTGRES_USER" --force --if-exists "$TEST_DB" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker compose exec -T postgres dropdb -U "$POSTGRES_USER" --force --if-exists "$TEST_DB" >/dev/null 2>&1 || true
docker compose exec -T postgres createdb -U "$POSTGRES_USER" -T template0 "$TEST_DB"

# Cluster diferente do de produção? Aqui é o mesmo; --no-owner evita erro se o
# dump veio de outro usuário. O objetivo é provar que os dados restauram.
docker compose exec -T postgres pg_restore \
  -U "$POSTGRES_USER" -d "$TEST_DB" \
  --exit-on-error --no-owner --no-privileges < "$DUMP"

TABELAS="$(docker compose exec -T postgres psql -U "$POSTGRES_USER" -d "$TEST_DB" -tAc \
  "select count(*) from information_schema.tables where table_schema = 'public'")"
[ "${TABELAS:-0}" -gt 0 ] || die "restore não criou tabelas."

log "tabelas no banco restaurado: $TABELAS"
docker compose exec -T postgres psql -U "$POSTGRES_USER" -d "$TEST_DB" -c \
  "select relname, n_live_tup from pg_stat_user_tables order by n_live_tup desc limit 10;" \
  || true

log "ok; banco temporário será removido."
