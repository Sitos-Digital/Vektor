#!/usr/bin/env bash
# Instala o backup diário no crontab do usuário atual (que precisa estar no
# grupo docker). Idempotente: substitui a linha marcada com # vektor-backup.
#
# Uso: make install-cron
set -Eeuo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

log() { printf '\033[1;34m[cron]\033[0m %s\n' "$*"; }
die() { printf '\033[1;31m[cron]\033[0m %s\n' "$*" >&2; exit 1; }

command -v crontab >/dev/null 2>&1 || die "crontab não instalado (dnf install cronie no Rocky)."
command -v docker >/dev/null 2>&1 || die "docker não está no PATH."
chmod +x scripts/backup-r2.sh
mkdir -p logs

LINHA="17 3 * * * cd '$ROOT' && bash scripts/backup-r2.sh >> '$ROOT/logs/backup.log' 2>&1 # vektor-backup"

ATUAL="$(crontab -l 2>/dev/null || true)"
NOVO="$(printf '%s\n' "$ATUAL" | grep -v 'vektor-backup' || true)"
printf '%s\n%s\n' "$NOVO" "$LINHA" | sed '/^$/d' | crontab -

log "agendado: $LINHA"
log "log: $ROOT/logs/backup.log"
if command -v systemctl >/dev/null 2>&1 \
  && ! systemctl is-active --quiet cron \
  && ! systemctl is-active --quiet crond; then
  log "atenção: o serviço cron/crond não está ativo (systemctl enable --now crond)."
fi
