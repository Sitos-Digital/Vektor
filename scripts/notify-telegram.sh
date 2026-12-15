#!/usr/bin/env bash
# Envia uma mensagem de teste/operacional ao Telegram configurado no .env.
#
# Uso: make notify TEXTO="teste do vektor"
#      bash scripts/notify-telegram.sh "alerta manual"
set -Eeuo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

die() { printf '\033[1;31m[telegram]\033[0m %s\n' "$*" >&2; exit 1; }

[ -f .env ] || die ".env não existe."
set -a
# shellcheck disable=SC1091
. <(tr -d '\r' < ./.env)
set +a

[ -n "${TELEGRAM_BOT_TOKEN:-}" ] || die "TELEGRAM_BOT_TOKEN vazio no .env."
[ -n "${TELEGRAM_CHAT_ID:-}" ] || die "TELEGRAM_CHAT_ID vazio no .env."
[ "$#" -ge 1 ] || die "uso: scripts/notify-telegram.sh <texto>"
command -v curl >/dev/null 2>&1 || die "curl não instalado."

TEXTO="$*"
curl -fsS -X POST "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage" \
  --data-urlencode "chat_id=${TELEGRAM_CHAT_ID}" \
  --data-urlencode "text=${TEXTO}" \
  --data-urlencode "disable_web_page_preview=true" \
  >/dev/null

echo "[telegram] mensagem enviada"
