#!/usr/bin/env bash
# Fase 1 — Extração de leads (expansão, Thompson sampling, coleta e deduplicação).
# Este script testa a camada de extração/busca de leads da esteira.
#
# Uso: bash scripts/test-fase-01.sh   (ou make test-fase-1)
set -Eeuo pipefail
source "$(dirname -- "${BASH_SOURCE[0]}")/lib/test-fase.sh"

FASE=1
titulo_fase "Fase 1 — Extração de leads"
rodar_dependencias "$FASE"
carregar_env

if ! precondicoes_stack; then
  teste_finalizar "$FASE"
  exit 1
fi

secao "Worker de expansão e configuração"
if sidecar_http /workers "$TESTE_TMP/workers.json"; then
  if grep -q '"nome":"expansion"' "$TESTE_TMP/workers.json"; then
    teste_ok "worker expansion registrado no sidecar"
  else
    teste_falha "worker expansion ausente em GET /workers"
  fi
else
  teste_falha "não foi possível consultar GET /workers"
fi
if sidecar_http /health "$TESTE_TMP/health.json"; then
  if [ "$(json_campo "$TESTE_TMP/health.json" "dryRun")" = "false" ]; then
    teste_ok "sidecar fora de dry-run (coleta habilitada)"
  else
    teste_falha "sidecar em SIDECAR_DRY_RUN=1; a coleta não roda"
  fi
fi
if [ "${EXPANSION_NICHO:-estetica}" = "estetica" ] && [ "${EXPANSION_REGIAO:-campo-mourao-pr}" = "campo-mourao-pr" ]; then
  teste_ok "célula piloto configurada: estetica × campo-mourao-pr"
else
  teste_falha "célula piloto fora do esperado (EXPANSION_NICHO=${EXPANSION_NICHO:-vazio}, EXPANSION_REGIAO=${EXPANSION_REGIAO:-vazio})"
fi

secao "Thompson sampling, quarentena, supressão e configuração (unitário)"
if docker compose exec -T sidecar node --input-type=module \
  < "$ROOT/scripts/test-apoio/fase-01-extracao.mjs" >"$TESTE_TMP/fase1-node.log" 2>&1; then
  teste_ok "Thompson, quarentena em Postgres, supressão e config de expansão passaram"
else
  teste_falha "unidade de extração falhou: $(tail -n 6 "$TESTE_TMP/fase1-node.log" | tr '\n' ' ' | cut -c1-400)"
fi

secao "Células, coleta e deduplicação no banco/API"
q="$(psql_q "select count(*) from thompson_cells where quarentena_ate is null or quarentena_ate <= now()" || echo erro)"
if [[ "$q" =~ ^[0-9]+$ ]] && [ "$q" -ge 1 ]; then
  teste_ok "há célula Thompson ativa para sorteio ($q)"
else
  teste_falha "nenhuma célula Thompson ativa (contagem=$q); rode o worker expansion"
fi
q="$(psql_q "select count(*) from (select \"placeId\" from \"Negocio\" where \"placeId\" is not null group by \"placeId\" having count(*) > 1) t" || echo erro)"
if [ "$q" = "0" ]; then
  teste_ok "nenhum placeId duplicado em Negocio"
else
  teste_falha "há placeId duplicado em Negocio (contagem=$q)"
fi
coletados="$(psql_q "select count(*) from \"Negocio\" where origem = 'rastro'" || echo erro)"
if [[ "$coletados" =~ ^[0-9]+$ ]] && [ "$coletados" -ge 1 ]; then
  teste_ok "há lead coletado pelo rastro no banco ($coletados)"
else
  teste_pula "nenhum lead com origem=rastro ainda (contagem=$coletados); o teste de deduplicação abaixo cobre a API"
fi

place_id="vektor-teste-fase1-dedup-$$-$RANDOM"
nome_dedup="Teste-Fase1-dedup-$$-$RANDOM"
extra="\"placeId\":\"$place_id\",\"cidade\":\"Campo Mourão\""
if criar_negocio_teste "$nome_dedup" "$extra"; then
  id1="$NEGOCIO_TESTE_ID"
  api_pedido POST /api/v1/negocios "{\"nome\":\"$nome_dedup\",$extra}" "$TESTE_TMP/dedup-2.json" >/dev/null
  id2="$(json_campo "$TESTE_TMP/dedup-2.json" "negocio.id")"
  if [ -n "$id2" ] && [ "$id2" != "$id1" ] && [[ "$id2" =~ ^[A-Za-z0-9_-]{1,80}$ ]]; then
    registrar_limpeza "limpar_negocio $(printf '%q' "$id2")"
  fi
  status="$(api_pedido GET "/api/v1/negocios?q=${nome_dedup}" "" "$TESTE_TMP/dedup-lista.json")"
  quantidade="$(docker compose exec -T sidecar node -e '
    let s = "";
    process.stdin.on("data", (d) => { s += d; }).on("end", () => {
      try {
        const j = JSON.parse(s);
        const arr = Array.isArray(j.negocios) ? j.negocios : [];
        process.stdout.write(String(arr.filter((n) => (n.placeId || "") === process.argv[1] || (n.nome || "") === process.argv[2]).length));
      } catch { process.stdout.write("erro"); }
    });
  ' "$place_id" "$nome_dedup" < "$TESTE_TMP/dedup-lista.json" 2>/dev/null || echo erro)"
  if [ "$status" = "200" ] && [ "$quantidade" = "1" ]; then
    teste_ok "mesmo placeId coletado duas vezes não duplicou o lead (API retornou 1)"
  else
    teste_falha "deduplicação por placeId falhou (HTTP $status, ocorrências=$quantidade)"
  fi
else
  teste_falha "não foi possível criar lead temporário para o teste de deduplicação"
fi

teste_finalizar "$FASE"
