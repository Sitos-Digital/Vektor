#!/usr/bin/env bash
# Atualiza os clones vendorizados para os refs de forks.env e reaplica patches.
# `vendor/` é descartável: edite no fork, nunca aqui. Use FORCE=1 para
# descartar alterações locais no vendor.
#
# Uso: make update-forks [FORCE=1]
set -Eeuo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

log() { printf '\033[1;34m[forks]\033[0m %s\n' "$*"; }
die() { printf '\033[1;31m[forks]\033[0m %s\n' "$*" >&2; exit 1; }

# shellcheck disable=SC1091
. <(tr -d '\r' < ./forks.env)

FARO_REPO="${FARO_REPO:-https://github.com/joaovitormarquesdev/faro.git}"
FARO_REF="${FARO_REF:-33ecb436adae87399bf8a8e969bebbb0a4402af9}"
SELLBIRD_REPO="${SELLBIRD_REPO:-https://github.com/ethanplusai/sellbird.git}"
SELLBIRD_REF="${SELLBIRD_REF:-v0.5.0}"
FORCE="${FORCE:-0}"

update_one() {
  local nome="$1" repo="$2" ref="$3" dir="$4"

  if [ ! -d "$dir/.git" ]; then
    log "clonando $nome"
    git clone --quiet "$repo" "$dir"
  fi

  # Patches aplicados por `git apply --index` aparecem no índice, mas não em
  # `git diff`; só bloqueia edição manual não commitada em arquivo rastreado.
  if [ "$FORCE" != "1" ] && ! git -C "$dir" diff --quiet; then
    die "$dir tem alterações locais não aplicadas por patch. Rode com FORCE=1 para descartar (edite no fork)."
  fi

  log "atualizando $nome para ${ref:0:12}"
  git -C "$dir" fetch --quiet --tags origin
  git -C "$dir" checkout --quiet --detach "$ref"
  git -C "$dir" reset --quiet --hard "$ref"
  git -C "$dir" clean --quiet -fdx
}

update_one "Faro" "$FARO_REPO" "$FARO_REF" "vendor/faro"

if [ -d vendor/sellbird/.git ]; then
  update_one "Sellbird" "${SELLBIRD_REPO}" "${SELLBIRD_REF}" "vendor/sellbird"
fi

# O clean removeu arquivos não rastreados; regenera o env mínimo do Faro.
bash scripts/write-faro-env.sh

bash scripts/apply-patches.sh faro
if [ -d vendor/sellbird/.git ]; then
  bash scripts/apply-patches.sh sellbird
fi

log "pronto. Rebuild com: make build && make up"
