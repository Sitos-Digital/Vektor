#!/usr/bin/env bash
# Restaura um dump do Postgres e, opcionalmente, os volumes dados/ e sessao/.
#
# Uso:
#   scripts/restore.sh backups/postgres-20261213T031700Z.dump
#   scripts/restore.sh backups/postgres-...dump --volumes   # inclui dados/sessão
#   scripts/restore.sh backups/postgres-...dump --yes
set -Eeuo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

log() { printf '\033[1;34m[restore]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[restore]\033[0m %s\n' "$*" >&2; }
die() { printf '\033[1;31m[restore]\033[0m %s\n' "$*" >&2; exit 1; }

[ -f .env ] || die ".env não existe."
set -a
# shellcheck disable=SC1091
. <(tr -d '\r' < ./.env)
set +a

DUMP=""
RESTORE_VOLUMES=0
ASSUME_YES=0
for arg in "$@"; do
  case "$arg" in
    --volumes) RESTORE_VOLUMES=1 ;;
    --yes|-y) ASSUME_YES=1 ;;
    -* ) die "opção desconhecida: $arg" ;;
    *) [ -z "$DUMP" ] && DUMP="$arg" || die "mais de um dump informado." ;;
  esac
done

[ -n "$DUMP" ] || die "uso: scripts/restore.sh <dump> [--volumes] [--yes]"
[ -f "$DUMP" ] || die "dump não encontrado: $DUMP"
DUMP="$(cd "$(dirname "$DUMP")" && pwd)/$(basename "$DUMP")"
BACKUP_DIR="$(dirname "$DUMP")"
STAMP="$(basename "$DUMP" | sed -E 's/^postgres-(.+)\.dump$/\1/')"

PROJECT="${COMPOSE_PROJECT_NAME:-vektor}"

log "dump: $DUMP"
log "banco: ${POSTGRES_DB} (dono ${POSTGRES_USER})"
if [ "$RESTORE_VOLUMES" = "1" ]; then
  log "volumes: dados, sessao e vozes (${STAMP})"
fi

if [ "$ASSUME_YES" != "1" ]; then
  warn "Isto APAGA os dados atuais do banco ${POSTGRES_DB} e, se pedido, os volumes."
  read -r -p "Digite 'restaurar' para continuar: " resposta
  [ "$resposta" = "restaurar" ] || die "cancelado."
fi

# 1. Para a aplicação (o Postgres continua de pé).
log "parando aplicação"
docker compose stop sistema sidecar whatsapp rastro voz faro-monitor caddy >/dev/null 2>&1 || true

# 2. Derruba conexões restantes e recria o banco vazio.
log "recriando banco"
docker compose exec -T postgres psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 -c \
  "select pg_terminate_backend(pid) from pg_stat_activity where datname = '${POSTGRES_DB}' and pid <> pg_backend_pid();" \
  >/dev/null
docker compose exec -T postgres dropdb -U "$POSTGRES_USER" --force --if-exists "$POSTGRES_DB"
docker compose exec -T postgres createdb -U "$POSTGRES_USER" -T template0 -O "$POSTGRES_USER" "$POSTGRES_DB"

# 3. Restore no mesmo cluster: preserva dono e grants.
log "pg_restore"
docker compose exec -T postgres pg_restore \
  -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  --exit-on-error < "$DUMP"

log "analyze"
docker compose exec -T postgres vacuumdb -U "$POSTGRES_USER" --analyze-in-stages -d "$POSTGRES_DB" >/dev/null

# 4. Volumes (opcional).
if [ "$RESTORE_VOLUMES" = "1" ]; then
  for vol in dados sessao vozes; do
    TAR="$BACKUP_DIR/${vol}-${STAMP}.tar.gz"
    if [ ! -f "$TAR" ]; then
      warn "arquivo $TAR não existe; volume $vol não será restaurado."
      continue
    fi
    nome="${PROJECT}_${vol}"
    if ! docker volume inspect "$nome" >/dev/null 2>&1; then
      log "criando volume $vol"
      docker volume create "$nome" >/dev/null
    fi
    log "restaurando volume $vol"
    docker run --rm --user 0:0 \
      -v "$nome:/dst" \
      -v "$BACKUP_DIR:/backup:ro" \
      alpine:3.20 sh -c \
      "find /dst -mindepth 1 -maxdepth 1 -exec rm -rf {} + && tar -xzf '/backup/$(basename "$TAR")' -C /dst"
  done
fi

log "subindo aplicação"
docker compose up -d --remove-orphans

cat <<'FIM'

[restore] concluído.

Confira:
  make health
  docker compose logs --tail=100 sistema sidecar
  - login no painel
  - uma prévia pública ainda abre
  - WhatsApp reconectado (se restaurou o volume sessao)

Se usava os profiles proxy/monitoring, suba de novo:
  make up-proxy && make up-monitoring
FIM
