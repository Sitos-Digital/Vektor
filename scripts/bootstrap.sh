#!/usr/bin/env bash
# Prepara um clone da VPS: .env, forks vendorizados e patches.
# Idempotente: pode rodar de novo sem apagar banco, volumes ou segredos.
#
# Uso: make setup
set -Eeuo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

log() { printf '\033[1;34m[setup]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[setup]\033[0m %s\n' "$*" >&2; }
die() { printf '\033[1;31m[setup]\033[0m %s\n' "$*" >&2; exit 1; }

need() { command -v "$1" >/dev/null 2>&1 || die "faltou '$1' no PATH."; }
need git
need openssl

# SKIP_DOCKER_CHECK=1 permite gerar .env/forks em máquina sem Docker (CI,
# Windows com Docker Desktop desligado). No deploy real, deixe ligado.
if [ "${SKIP_DOCKER_CHECK:-0}" != "1" ]; then
  need docker
  docker compose version >/dev/null 2>&1 || die "docker compose (plugin v2) não respondeu."
  compose_version="$(docker compose version --short 2>/dev/null || true)"
  compose_version="${compose_version#v}"
  case "$compose_version" in
    2.2[4-9]*|2.[3-9][0-9]*|[3-9].*) ;;
    "") warn "não consegui ler a versão do Compose; exijo v2.24+ (tag !override)." ;;
    *) warn "Compose $compose_version pode não aceitar !override; atualize para v2.24+." ;;
  esac
fi

# --- forks ------------------------------------------------------------------
# shellcheck disable=SC1091
[ -f forks.env ] && . <(tr -d '\r' < ./forks.env)

FARO_REPO="${FARO_REPO:-https://github.com/joaovitormarquesdev/faro.git}"
FARO_REF="${FARO_REF:-33ecb436adae87399bf8a8e969bebbb0a4402af9}"

clone_fork() {
  local nome="$1" repo="$2" ref="$3" dir="$4"

  if [ -d "$dir/.git" ]; then
    local atual
    atual="$(git -C "$dir" rev-parse HEAD)"
    if [ "$atual" = "$ref" ]; then
      log "$nome já está no commit $ref"
    else
      warn "$nome está em ${atual:0:12}, esperado ${ref:0:12}; rode 'make update-forks' quando puder."
    fi
    return
  fi

  if [ -e "$dir" ] && [ -n "$(ls -A "$dir" 2>/dev/null || true)" ]; then
    die "$dir existe e não é um clone git. Remova ou renomeie antes de continuar."
  fi

  rm -rf "$dir"
  log "clonando $nome de $repo"
  git clone --quiet "$repo" "$dir"
  if ! git -C "$dir" checkout --quiet --detach "$ref"; then
    git -C "$dir" fetch --quiet --tags origin
    git -C "$dir" checkout --quiet --detach "$ref"
  fi
  log "$nome em ${ref:0:12}"
}

mkdir -p vendor
clone_fork "Faro" "$FARO_REPO" "$FARO_REF" "vendor/faro"

if [ "${CLONE_SELLBIRD:-0}" = "1" ]; then
  SELLBIRD_REPO="${SELLBIRD_REPO:-https://github.com/ethanplusai/sellbird.git}"
  SELLBIRD_REF="${SELLBIRD_REF:-v0.5.0}"
  clone_fork "Sellbird" "$SELLBIRD_REPO" "$SELLBIRD_REF" "vendor/sellbird"
fi

# --- .env e segredos --------------------------------------------------------
if [ ! -f .env ]; then
  cp .env.example .env
  log ".env criado a partir de .env.example"
else
  log ".env existente preservado"
fi
# Normaliza CRLF (edição no Windows) para os `source` seguintes e o Compose.
sed -i 's/\r$//' .env
chmod 600 .env

gen_hex() { openssl rand -hex "$1"; }

get_env() {
  sed -n "s/^$1=//p" .env | tail -n 1 | sed -e 's/^"//' -e 's/"$//'
}

set_env() {
  local chave="$1" valor="$2"
  if grep -qE "^${chave}=" .env; then
    # Valores gerados são hexadecimais; o delimitador | evita problema com /.
    sed -i "s|^${chave}=.*|${chave}=${valor}|" .env
  else
    printf '%s=%s\n' "$chave" "$valor" >> .env
  fi
}

ensure_secret() {
  local chave="$1" bytes="$2" atual
  atual="$(get_env "$chave")"
  if [ -z "$atual" ] || [ "$atual" = "__GERAR__" ]; then
    set_env "$chave" "$(gen_hex "$bytes")"
    log "segredo gerado: $chave"
  fi
}

ensure_secret POSTGRES_PASSWORD 24
ensure_secret APP_SECRET 32
ensure_secret RASTRO_TOKEN 24
ensure_secret WHATSAPP_TOKEN 24
ensure_secret VOZ_TOKEN 24
ensure_secret MONITOR_TOKEN 24

PG_USER="$(get_env POSTGRES_USER)"
PG_PASS="$(get_env POSTGRES_PASSWORD)"
PG_DB="$(get_env POSTGRES_DB)"
[ -n "$PG_USER" ] && [ -n "$PG_PASS" ] && [ -n "$PG_DB" ] \
  || die "POSTGRES_USER/POSTGRES_PASSWORD/POSTGRES_DB vazios no .env."

# O banco é local ao compose; a URL é derivada para não ficar dessincronizada.
set_env DATABASE_URL "postgresql://${PG_USER}:${PG_PASS}@postgres:5432/${PG_DB}"

# O compose do Faro usa `env_file: .env`, resolvido relativo a vendor/faro/.
# Geramos um arquivo mínimo (sem R2/AWS/Telegram), não um symlink do root.
bash scripts/write-faro-env.sh

# --- patches ----------------------------------------------------------------
bash scripts/apply-patches.sh faro
if [ -d vendor/sellbird/.git ]; then
  bash scripts/apply-patches.sh sellbird
fi

mkdir -p backups logs
chmod 700 backups
chmod +x scripts/*.sh 2>/dev/null || true

APP_URL_ATUAL="$(get_env APP_URL)"
DOMINIO_ATUAL="$(get_env PAINEL_DOMINIO)"
case "$APP_URL_ATUAL" in
  ""|*seudominio.com*) warn "APP_URL ainda é o exemplo ($APP_URL_ATUAL). Edite o .env antes de expor o painel." ;;
esac
case "$DOMINIO_ATUAL" in
  ""|*seudominio.com*) warn "PAINEL_DOMINIO ainda é o exemplo ($DOMINIO_ATUAL). Edite o .env antes de usar o profile proxy." ;;
esac
ACME_ATUAL="$(get_env ACME_EMAIL)"
case "$ACME_ATUAL" in
  ""|*seudominio.com*) warn "ACME_EMAIL ainda é o exemplo ($ACME_ATUAL). Edite o .env antes do Caddy." ;;
esac

cat <<'FIM'

[setup] pronto.

Próximos passos:
  1. Edite o .env (APP_URL, PAINEL_DOMINIO e, se for usar, R2/Telegram).
  2. make up            # sobe Postgres, Faro, sidecar e Beszel
  3. make health        # confere a API e a RAM
  4. make up-proxy      # opcional: TLS do painel com Caddy
  5. make up-monitoring # opcional: Beszel agent + Uptime Kuma (preencha BESZEL_KEY)
  6. make install-cron  # backup diário do Postgres e das sessões
FIM
