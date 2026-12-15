#!/usr/bin/env bash
# Backup diário: Postgres (pg_dump custom) + dados/ + sessão Baileys + vozes.
# Grava localmente em backups/ e envia ao Cloudflare R2 quando configurado.
#
# Uso: make backup   (ou ./scripts/backup-r2.sh)
set -Eeuo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# Cron costuma ter PATH mínimo; o AWS CLI mora em /usr/local/bin.
export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:${PATH:-}"

log() { printf '\033[1;34m[backup]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[backup]\033[0m %s\n' "$*" >&2; }
die() { printf '\033[1;31m[backup]\033[0m %s\n' "$*" >&2; exit 1; }

[ -f .env ] || die ".env não existe; rode 'make setup'."
set -a
# shellcheck disable=SC1091
. <(tr -d '\r' < ./.env)
set +a

PROJECT="${COMPOSE_PROJECT_NAME:-vektor}"
BACKUP_DIR="$ROOT/backups"
mkdir -p "$BACKUP_DIR" "$ROOT/logs"
chmod 700 "$BACKUP_DIR"
umask 077

# Evita duas execuções simultâneas (cron + manual).
exec 9>"$ROOT/logs/backup.lock"
if command -v flock >/dev/null 2>&1; then
  flock -n 9 || { log "outro backup já está em execução; saindo."; exit 0; }
fi

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
log "início $STAMP (projeto $PROJECT)"

# Espaço em disco antes de começar, para não gerar dump truncado.
if command -v df >/dev/null 2>&1; then
  AVAIL="$(df -PB1 "$BACKUP_DIR" | awk 'NR==2 {print $4}')"
  if [ "${AVAIL:-0}" -lt 2000000000 ]; then
    die "menos de 2 GB livres em $BACKUP_DIR; backup abortado."
  fi
fi

DUMP="$BACKUP_DIR/postgres-$STAMP.dump"
PART="$DUMP.part"

log "pg_dump"
docker compose exec -T postgres pg_dump \
  -U "${POSTGRES_USER}" \
  -d "${POSTGRES_DB}" \
  --format=custom --compress=6 --no-password \
  > "$PART"

[ -s "$PART" ] || die "dump vazio; algo falhou."
mv "$PART" "$DUMP"

# TOC legível + leitura completa dos blocos (pega truncamento/corrupção).
docker run --rm -i postgres:16-alpine pg_restore --list < "$DUMP" >/dev/null \
  || die "dump inválido (TOC)."
docker run --rm -i postgres:16-alpine pg_restore --file=/dev/null < "$DUMP" >/dev/null \
  || die "dump inválido (leitura completa)."

( cd "$BACKUP_DIR" && sha256sum "postgres-$STAMP.dump" > "postgres-$STAMP.dump.sha256" )

# Globals (roles) para reconstruir um cluster do zero.
GLOBALS="$BACKUP_DIR/globals-$STAMP.sql"
if docker compose exec -T postgres pg_dumpall -U "${POSTGRES_USER}" --globals-only \
  > "$GLOBALS.part" 2>/dev/null; then
  mv "$GLOBALS.part" "$GLOBALS"
else
  rm -f "$GLOBALS.part"
  warn "pg_dumpall --globals-only falhou; seguindo sem globals."
fi

# Volumes persistentes. `dados` guarda uploads; `sessao` é o QR do WhatsApp.
for vol in dados sessao vozes; do
  nome="${PROJECT}_${vol}"
  if ! docker volume inspect "$nome" >/dev/null 2>&1; then
    warn "volume $nome não existe; pulando."
    continue
  fi
  log "volume $vol"
  docker run --rm --user 0:0 \
    -v "$nome:/src:ro" \
    -v "$BACKUP_DIR:/backup" \
    alpine:3.20 tar -C /src -czf "/backup/${vol}-${STAMP}.tar.gz" . \
    || warn "falha ao compactar $vol."
done

# --- Cloudflare R2 ----------------------------------------------------------
if [ -z "${R2_BUCKET:-}" ]; then
  warn "R2_BUCKET vazio: backup apenas local em $BACKUP_DIR."
else
  command -v aws >/dev/null 2>&1 || die "AWS CLI não instalado; instale awscli v2 ou esvazie R2_BUCKET."
  [ -n "${R2_ENDPOINT:-}" ] || die "R2_ENDPOINT vazio."
  [ -n "${AWS_ACCESS_KEY_ID:-}" ] && [ -n "${AWS_SECRET_ACCESS_KEY:-}" ] \
    || die "credenciais R2 ausentes no .env."

  export AWS_DEFAULT_REGION="auto"
  export AWS_EC2_METADATA_DISABLED="true"

  log "enviando para R2 (${R2_BUCKET}/${R2_PREFIX:-vektor}/$STAMP)"
  for arquivo in "$BACKUP_DIR"/*"$STAMP"*; do
    [ -f "$arquivo" ] || continue
    chave="${R2_PREFIX:-vektor}/$STAMP/$(basename "$arquivo")"
    aws s3 cp "$arquivo" "s3://${R2_BUCKET}/${chave}" \
      --endpoint-url "$R2_ENDPOINT" \
      --only-show-errors
  done

  # Confere o dump remoto (tamanho).
  TAM_LOCAL="$(stat -c '%s' "$DUMP" 2>/dev/null || wc -c < "$DUMP" | tr -d ' ')"
  TAM_REMOTO="$(aws s3api head-object \
    --bucket "$R2_BUCKET" \
    --key "${R2_PREFIX:-vektor}/$STAMP/$(basename "$DUMP")" \
    --endpoint-url "$R2_ENDPOINT" \
    --query 'ContentLength' --output text)"
  [ "$TAM_LOCAL" = "$TAM_REMOTO" ] || die "tamanho remoto ($TAM_REMOTO) != local ($TAM_LOCAL)."
  log "R2 ok ($TAM_LOCAL bytes no dump)"
fi

# --- retenção local ---------------------------------------------------------
RETENCAO="${BACKUP_RETENCAO_DIAS:-14}"
find "$BACKUP_DIR" -maxdepth 1 -type f \
  \( -name 'postgres-*.dump' -o -name 'postgres-*.dump.sha256' \
     -o -name 'globals-*.sql' -o -name 'dados-*.tar.gz' \
     -o -name 'sessao-*.tar.gz' -o -name 'vozes-*.tar.gz' \) \
  -mtime "+$((RETENCAO - 1))" -print -delete 2>/dev/null || true

log "fim $STAMP"
ls -lh "$BACKUP_DIR" | tail -n +2 || true
