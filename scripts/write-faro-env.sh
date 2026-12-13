#!/usr/bin/env bash
# Gera vendor/faro/.env com APENAS as variáveis que o Faro precisa.
# Assim o container do painel não recebe credenciais de R2, Telegram, Beszel
# ou qualquer outro segredo que só o host/sidecar usam.
#
# Uso: scripts/write-faro-env.sh  (chamado por make setup/update-forks)
set -Eeuo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

[ -f .env ] || { echo "[env-faro] .env não existe; rode make setup." >&2; exit 1; }
[ -d vendor/faro ] || { echo "[env-faro] vendor/faro não existe; rode make setup." >&2; exit 1; }

set -a
# shellcheck disable=SC1091
. <(tr -d '\r' < ./.env)
set +a

ARQUIVO="vendor/faro/.env"
umask 077

cat > "$ARQUIVO" <<EOF
# Gerado por scripts/write-faro-env.sh a partir do .env raiz.
# NAO edite: mudancas aqui somem no proximo make setup/update-forks.
# Chaves de provedores ficam cifradas no banco (painel -> Conexoes).
DATABASE_URL="${DATABASE_URL}"
APP_SECRET="${APP_SECRET}"
APP_URL="${APP_URL}"
RASTRO_URL="http://rastro:4310"
RASTRO_TOKEN="${RASTRO_TOKEN}"
WHATSAPP_URL="http://whatsapp:4320"
WHATSAPP_TOKEN="${WHATSAPP_TOKEN}"
VOZ_URL="http://voz:4330"
VOZ_TOKEN="${VOZ_TOKEN}"
MONITOR_TOKEN="${MONITOR_TOKEN}"
EOF

chmod 600 "$ARQUIVO"
echo "[env-faro] vendor/faro/.env gerado (somente variáveis do Faro)."
