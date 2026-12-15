#!/usr/bin/env bash
# Aplica os patches versionados em patches/<alvo>/ ao clone vendor/<alvo>.
# Idempotente: patch já aplicado é ignorado.
#
# Uso: scripts/apply-patches.sh [faro|sellbird]
set -Eeuo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET="${1:-faro}"

log() { printf '\033[1;34m[patch]\033[0m %s\n' "$*"; }
die() { printf '\033[1;31m[patch]\033[0m %s\n' "$*" >&2; exit 1; }

case "$TARGET" in
  faro|sellbird) ;;
  *) die "alvo inválido: $TARGET (use faro ou sellbird)" ;;
esac

DIR="$ROOT/vendor/$TARGET"
[ -d "$DIR/.git" ] || die "vendor/$TARGET não é um clone git; rode 'make setup' primeiro."

shopt -s nullglob
PATCHES=("$ROOT/patches/$TARGET"/*.patch)
if [ ${#PATCHES[@]} -eq 0 ]; then
  log "nenhum patch em patches/$TARGET/"
  exit 0
fi

cd "$DIR"

for patch in "${PATCHES[@]}"; do
  nome="$(basename "$patch")"

  # Já aplicado (no working tree ou em um commit do fork)? Não duplica.
  # O fallback com -C1 cobre patches posteriores que alteram contexto do mesmo arquivo.
  if git apply --reverse --check "$patch" >/dev/null 2>&1 || git apply --reverse --check -C1 "$patch" >/dev/null 2>&1; then
    log "já aplicado: $nome"
    continue
  fi

  if ! git apply --check "$patch" >/dev/null 2>&1; then
    die "não foi possível aplicar $nome. O upstream mudou? Atualize o patch no fork."
  fi

  git apply --index "$patch"
  log "aplicado: $nome"
done
