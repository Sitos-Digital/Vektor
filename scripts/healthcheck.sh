#!/usr/bin/env bash
# Diagnóstico rápido da stack. Não altera nada.
#
# Uso: make health
set -Eeuo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

ok() { printf '\033[1;32m[ok]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[aviso]\033[0m %s\n' "$*"; }
fail() { printf '\033[1;31m[falha]\033[0m %s\n' "$*"; }

[ -f .env ] || { fail ".env não existe; rode 'make setup'."; exit 1; }
set -a
# shellcheck disable=SC1091
. <(tr -d '\r' < ./.env)
set +a

FALHOU=0
PORTA="${PAINEL_PORTA:-3000}"

if command -v curl >/dev/null 2>&1; then
  CODIGO="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${PORTA}/api/v1" || true)"
  case "$CODIGO" in
    200|401) ok "API respondeu HTTP $CODIGO em 127.0.0.1:${PORTA}" ;;
    *) fail "API não respondeu (HTTP ${CODIGO:-000}); veja 'docker compose logs sistema'."; FALHOU=1 ;;
  esac
else
  warn "curl não instalado; pulando teste HTTP do painel."
fi

if docker compose exec -T postgres pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB" >/dev/null 2>&1; then
  ok "Postgres pronto"
else
  fail "Postgres não está pronto"; FALHOU=1
fi

if docker compose exec -T sidecar node -e \
  "fetch('http://127.0.0.1:'+(process.env.SIDECAR_PORT||4400)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" \
  >/dev/null 2>&1; then
  ok "sidecar saudável"
else
  fail "sidecar não respondeu /health"; FALHOU=1
fi

echo
docker compose ps

echo
if [ -r /proc/meminfo ]; then
  TOTAL="$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)"
  DISPONIVEL="$(awk '/MemAvailable/ {print int($2/1024)}' /proc/meminfo)"
  USADO=$((TOTAL - DISPONIVEL))
  echo "RAM: ${USADO} MB usados de ${TOTAL} MB (${DISPONIVEL} MB disponíveis)"
  if [ "$USADO" -gt 1800 ]; then
    warn "acima do alvo de 1,8 GB em repouso; veja docs/runbook.md (RAM)."
  else
    ok "dentro do orçamento de repouso (< 1,8 GB usados)"
  fi
fi

if command -v df >/dev/null 2>&1; then
  echo "Disco: $(df -h / | awk 'NR==2 {print $3" usados de "$2" ("$5")"}')"
fi

exit "$FALHOU"
