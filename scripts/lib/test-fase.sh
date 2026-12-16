#!/usr/bin/env bash
# Biblioteca comum dos testes por fase do vektor.
#
# Cada `scripts/test-fase-0N.sh` carrega este arquivo, roda as fases
# anteriores em sequência (salvo VEKTOR_TESTE_SEM_DEPS=1, usado apenas pelo
# encadeamento interno) e depois executa os testes da própria fase.
#
# Os testes assumem a stack no ar (`make up`) e rodam na VPS/Linux com Docker.
set -Eeuo pipefail

if [ -z "${ROOT:-}" ]; then
  ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
fi
cd "$ROOT"

TESTE_TMP="$(mktemp -d "${TMPDIR:-/tmp}/vektor-testes.XXXXXX")"
TESTE_OK=0
TESTE_FALHAS=0
TESTE_PULADOS=0
TESTE_LIMPEZAS=()
API_BASE="${API_BASE:-}"

limpar_negocio() {
  local id="$1"
  [[ "$id" =~ ^[A-Za-z0-9_-]{1,80}$ ]] || return 0
  local sql
  for sql in \
    "delete from instagram_queue where negocio_id = '$id'" \
    "delete from outreach_touches where negocio_id = '$id'" \
    "delete from lead_media where negocio_id = '$id'" \
    "delete from \"EventoPrevia\" where \"previaId\" in (select id from \"Previa\" where \"negocioId\" = '$id')" \
    "delete from \"Evento\" where \"negocioId\" = '$id'" \
    "delete from \"Previa\" where \"negocioId\" = '$id'" \
    "delete from \"Cobranca\" where \"negocioId\" = '$id'" \
    "delete from \"Cliente\" where \"negocioId\" = '$id'" \
    "delete from \"Negocio\" where id = '$id'"; do
    docker compose exec -T postgres psql -U "${POSTGRES_USER:-vektor}" -d "${POSTGRES_DB:-faro}" -q -c "$sql" >/dev/null 2>&1 || true
  done
}

limpar_supressao_hash() {
  local hash="$1"
  [[ "$hash" =~ ^[a-f0-9]{64}$ ]] || return 0
  docker compose exec -T postgres psql -U "${POSTGRES_USER:-vektor}" -d "${POSTGRES_DB:-faro}" -q -c \
    "delete from suppression_hashes where hash_sha256 = '$hash'" >/dev/null 2>&1 || true
}

registrar_limpeza() {
  TESTE_LIMPEZAS+=("$1")
}

_testes_limpar() {
  local i
  for ((i=${#TESTE_LIMPEZAS[@]}-1; i>=0; i--)); do
    # shellcheck disable=SC2294
    eval "${TESTE_LIMPEZAS[$i]}" >/dev/null 2>&1 || true
  done
  rm -rf "$TESTE_TMP"
}
trap _testes_limpar EXIT

titulo_fase() {
  printf '\n\033[1;36m════ %s ════\033[0m\n' "$*"
}

secao() {
  printf '\n\033[1;34m-- %s --\033[0m\n' "$*"
}

teste_ok() {
  TESTE_OK=$((TESTE_OK + 1))
  printf '  \033[1;32m[ok]\033[0m %s\n' "$*"
}

teste_falha() {
  TESTE_FALHAS=$((TESTE_FALHAS + 1))
  printf '  \033[1;31m[FALHA]\033[0m %s\n' "$*" >&2
}

teste_pula() {
  TESTE_PULADOS=$((TESTE_PULADOS + 1))
  printf '  \033[1;33m[skip]\033[0m %s\n' "$*"
}

teste_info() {
  printf '  \033[1;30m[info]\033[0m %s\n' "$*"
}

# Roda as fases 1..(fase-1) antes da fase atual. Cada fase é um script próprio.
rodar_dependencias() {
  local fase="$1"
  if [ "${VEKTOR_TESTE_SEM_DEPS:-0}" = "1" ]; then
    return 0
  fi
  local i script
  for ((i = 1; i < fase; i++)); do
    script="$ROOT/scripts/test-fase-0${i}.sh"
    if [ ! -f "$script" ]; then
      echo "[falha] script pré-requisito ausente: $script" >&2
      exit 1
    fi
    printf '\n\033[1;35m>> Pré-requisito: executando a Fase %d antes da Fase %d\033[0m\n' "$i" "$fase"
    if ! VEKTOR_TESTE_SEM_DEPS=1 bash "$script"; then
      printf '\n\033[1;31m>> A Fase %d falhou; a Fase %d não pode ser aprovada sem os pré-requisitos.\033[0m\n' "$i" "$fase" >&2
      exit 1
    fi
  done
}

teste_finalizar() {
  local fase="$1"
  printf '\n\033[1;36mResumo Fase %s:\033[0m %d ok, %d falha(s), %d pulado(s)\n' \
    "$fase" "$TESTE_OK" "$TESTE_FALHAS" "$TESTE_PULADOS"
  if [ "$TESTE_FALHAS" -gt 0 ]; then
    printf '\033[1;31mFase %s REPROVADA (%d falha(s)).\033[0m\n' "$fase" "$TESTE_FALHAS" >&2
    return 1
  fi
  printf '\033[1;32mFase %s APROVADA.\033[0m\n' "$fase"
  return 0
}

carregar_env() {
  if [ ! -f "$ROOT/.env" ]; then
    echo "[falha] .env não existe em $ROOT; rode 'make setup'." >&2
    exit 1
  fi
  set -a
  # shellcheck disable=SC1091
  . <(tr -d '\r' < "$ROOT/.env")
  set +a
  API_BASE="${API_BASE:-http://127.0.0.1:${PAINEL_PORTA:-3000}}"
  export API_BASE
}

dc() {
  docker compose "$@"
}

psql_q() {
  # psql_q "<sql>" ["<banco>"] -> stdout (sem cabeçalho), código != 0 se erro
  local sql="$1"
  local db="${2:-${POSTGRES_DB:-faro}}"
  docker compose exec -T postgres psql -U "$POSTGRES_USER" -d "$db" -v ON_ERROR_STOP=1 -tA -c "$sql" 2>/dev/null
}

psql_exec() {
  local sql="$1"
  local db="${2:-${POSTGRES_DB:-faro}}"
  docker compose exec -T postgres psql -U "$POSTGRES_USER" -d "$db" -v ON_ERROR_STOP=1 -q -c "$sql" >/dev/null 2>&1
}

# Executa um script Node lido do stdin dentro do container do sidecar (cwd /app).
sidecar_node() {
  docker compose exec -T sidecar node --input-type=module "$@"
}

# Lê um campo de um JSON no arquivo (ex.: json_campo arq.json "negocio.id").
json_campo() {
  local arquivo="$1"
  local caminho="$2"
  docker compose exec -T sidecar node -e '
    let s = "";
    process.stdin.on("data", (d) => { s += d; }).on("end", () => {
      try {
        let v = JSON.parse(s);
        for (const k of process.argv[1].split(".").filter(Boolean)) {
          v = Array.isArray(v) && /^[0-9]+$/.test(k) ? v[Number(k)] : v?.[k];
        }
        process.stdout.write(v === undefined || v === null ? "" : (typeof v === "object" ? JSON.stringify(v) : String(v)));
      } catch (e) {
        process.stderr.write(String(e));
        process.exit(2);
      }
    });
  ' "$caminho" < "$arquivo" 2>/dev/null || true
}

# api_pedido <método> <caminho> [corpo] [arquivo_saida] [sem_auth=0|1] -> imprime HTTP status
api_pedido() {
  local metodo="$1"
  local caminho="$2"
  local corpo="${3-}"
  local arquivo="${4:-$TESTE_TMP/api.json}"
  local sem_auth="${5:-0}"
  local args=(-sS --max-time 60 -o "$arquivo" -w '%{http_code}' -X "$metodo")
  if [ "$sem_auth" != "1" ]; then
    args+=(-H "Authorization: Bearer ${FARO_API_KEY:-}")
  fi
  if [ -n "$corpo" ]; then
    args+=(-H "content-type: application/json" --data-binary "$corpo")
  fi
  local code
  if code="$(curl "${args[@]}" "${API_BASE}${caminho}" 2>"$TESTE_TMP/curl.err")"; then
    :
  else
    code="000"
  fi
  printf '%s' "$code"
}

# GET no sidecar por dentro do container (porta não publicada no host).
sidecar_http() {
  local caminho="$1"
  local arquivo="${2:-$TESTE_TMP/sidecar.json}"
  if docker compose exec -T sidecar node -e '
    const path = process.argv[1];
    fetch("http://127.0.0.1:" + (process.env.SIDECAR_PORT || 4400) + path)
      .then(async (r) => {
        const t = await r.text();
        process.stdout.write(t);
        process.exit(r.ok ? 0 : 1);
      })
      .catch((e) => { process.stderr.write(String(e)); process.exit(1); });
  ' "$caminho" > "$arquivo" 2>"$TESTE_TMP/sidecar-http.err"; then
    return 0
  fi
  return 1
}

# Cria um negócio temporário via API e registra limpeza automática.
# Define a global NEGOCIO_TESTE_ID (não use em command substitution, para não
# perder o registro de limpeza no subshell).
criar_negocio_teste() {
  local nome="$1"
  local extra="${2-}"
  local saida="$TESTE_TMP/negocio-criado.json"
  local corpo
  if [ -n "$extra" ]; then
    corpo="{\"nome\":\"$nome\",$extra}"
  else
    corpo="{\"nome\":\"$nome\"}"
  fi
  local status
  status="$(api_pedido POST /api/v1/negocios "$corpo" "$saida")"
  case "$status" in
    200|201) ;;
    *)
      printf 'HTTP %s: %s' "$status" "$(tr '\n' ' ' < "$saida" 2>/dev/null | cut -c1-200)" >&2
      return 1
      ;;
  esac
  local id
  id="$(json_campo "$saida" "negocio.id")"
  if [ -z "$id" ]; then
    id="$(json_campo "$saida" "id")"
  fi
  if [ -z "$id" ] || ! [[ "$id" =~ ^[A-Za-z0-9_-]{1,80}$ ]]; then
    printf 'resposta sem id: %s' "$(tr '\n' ' ' < "$saida" | cut -c1-200)" >&2
    return 1
  fi
  NEGOCIO_TESTE_ID="$id"
  registrar_limpeza "limpar_negocio $(printf '%q' "$id")"
  return 0
}

# Verifica se o container do serviço está rodando.
servico_rodando() {
  local servico="$1"
  docker compose ps --status running --services 2>/dev/null | grep -qx "$servico"
}

# Precondições de execução (não são a Fase 1 em si, mas qualquer fase da
# esteira precisa da stack no ar para rodar os testes de integração).
precondicoes_stack() {
  local falhas_antes="$TESTE_FALHAS"
  secao "Pré-requisitos da stack"
  if ! command -v docker >/dev/null 2>&1 || ! docker info >/dev/null 2>&1; then
    teste_falha "Docker não respondeu; rode na VPS com a stack no ar (ou inicie o Docker Desktop)"
    return 1
  fi
  if docker compose config -q >"$TESTE_TMP/compose-config.log" 2>&1; then
    teste_ok "docker compose config válido"
  else
    teste_falha "docker compose config falhou: $(tr '\n' ' ' < "$TESTE_TMP/compose-config.log" | cut -c1-300)"
    return 1
  fi
  if docker compose exec -T postgres pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB" >/dev/null 2>&1; then
    teste_ok "Postgres pronto"
  else
    teste_falha "Postgres não está pronto"
  fi
  if sidecar_http /health "$TESTE_TMP/sidecar-health.json" && \
     [ "$(json_campo "$TESTE_TMP/sidecar-health.json" "ok")" = "true" ] && \
     [ "$(json_campo "$TESTE_TMP/sidecar-health.json" "db")" = "ok" ]; then
    teste_ok "sidecar saudável (/health ok e db ok)"
  else
    teste_falha "sidecar /health não respondeu ok/db"
  fi
  local status
  if [ -z "${FARO_API_KEY:-}" ]; then
    teste_falha "FARO_API_KEY vazia no .env; crie uma chave no painel do Faro (http://127.0.0.1:${PAINEL_PORTA:-3000}/chaves) e preencha o .env"
  else
    teste_ok "FARO_API_KEY definida no .env"
  fi
  status="$(api_pedido GET /api/v1 "" "$TESTE_TMP/api-map.json")"
  if [ "$status" = "200" ] && grep -q '{' "$TESTE_TMP/api-map.json"; then
    teste_ok "GET /api/v1 autenticado com Bearer respondeu 200"
  elif [ "$status" = "401" ]; then
    teste_falha "GET /api/v1 com Bearer retornou 401 (FARO_API_KEY vazia, inválida ou revogada)"
  else
    teste_falha "GET /api/v1 retornou HTTP $status"
  fi
  status="$(api_pedido GET /api/v1/negocios "" "$TESTE_TMP/negocios.json")"
  if [ "$status" = "200" ] && grep -q '"negocios"' "$TESTE_TMP/negocios.json"; then
    teste_ok "GET /api/v1/negocios autenticado com Bearer (HTTP 200)"
  elif [ "$status" = "401" ]; then
    teste_falha "GET /api/v1/negocios com Bearer retornou 401 (confira FARO_API_KEY no .env)"
  else
    teste_falha "GET /api/v1/negocios com Bearer retornou HTTP $status"
  fi
  [ "$TESTE_FALHAS" -eq "$falhas_antes" ]
}
