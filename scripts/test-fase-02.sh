#!/usr/bin/env bash
# Fase 2 — Enriquecimento (OpenSERP, hard-stop de site, score, Apollo e sonda SMTP).
#
# Uso: bash scripts/test-fase-02.sh   (ou make test-fase-2)
# Este script sempre executa antes a Fase 1 (extração).
set -Eeuo pipefail
source "$(dirname -- "${BASH_SOURCE[0]}")/lib/test-fase.sh"

FASE=2
titulo_fase "Fase 2 — Enriquecimento de leads"
rodar_dependencias "$FASE"
carregar_env

secao "Worker de enriquecimento e configuração"
if sidecar_http /workers "$TESTE_TMP/workers.json"; then
  if grep -q '"nome":"enrichment"' "$TESTE_TMP/workers.json"; then
    teste_ok "worker enrichment registrado no sidecar"
  else
    teste_falha "worker enrichment ausente em GET /workers"
  fi
else
  teste_falha "não foi possível consultar GET /workers"
fi
if sidecar_http /health "$TESTE_TMP/health.json"; then
  if [ "$(json_campo "$TESTE_TMP/health.json" "dryRun")" = "false" ]; then
    teste_ok "sidecar fora de dry-run (enriquecimento habilitado)"
  else
    teste_falha "sidecar em SIDECAR_DRY_RUN=1; o enriquecimento não roda"
  fi
fi

secao "Score score_v1, bônus MX, hard-stop e sonda SMTP (unitário)"
if docker compose exec -T sidecar node --input-type=module \
  < "$ROOT/scripts/test-apoio/fase-02-enriquecimento.mjs" >"$TESTE_TMP/fase2-node.log" 2>&1; then
  teste_ok "todos os casos de score, MX, hard-stop, SMTP inválido e config de enriquecimento passaram"
else
  teste_falha "unidade de enriquecimento falhou: $(tail -n 6 "$TESTE_TMP/fase2-node.log" | tr '\n' ' ' | cut -c1-400)"
fi

secao "Invariantes de score e hard-stop no banco"
enriquecidos="$(psql_q "select count(*) from \"Negocio\" where score is not null and \"scoreVersao\" = 'score_v1'" || echo erro)"
if [[ "$enriquecidos" =~ ^[0-9]+$ ]] && [ "$enriquecidos" -ge 1 ]; then
  teste_ok "há leads enriquecidos com score_v1 no banco ($enriquecidos)"
else
  teste_falha "nenhum lead com score_v1 (contagem=$enriquecidos); o enriquecimento ainda não rodou"
fi

q="$(psql_q "select count(*) from \"Negocio\" where score is not null and (score < 0 or score > 100)" || echo erro)"
if [ "$q" = "0" ]; then
  teste_ok "scores estão em 0..100"
else
  teste_falha "scores fora de 0..100 (contagem=$q)"
fi
q="$(psql_q "select count(*) from \"Negocio\" where score is not null and (coalesce(\"scoreVersao\", '') <> 'score_v1' or coalesce(\"scoreDetalhe\", '') = '')" || echo erro)"
if [ "$q" = "0" ]; then
  teste_ok "todo lead com score tem scoreVersao=score_v1 e scoreDetalhe preenchido"
else
  teste_falha "lead com score sem versão/detalhe (contagem=$q)"
fi
q="$(psql_q "select count(*) from \"Negocio\" where score is not null and score < 60 and subestado = 'qualificado'" || echo erro)"
if [ "$q" = "0" ]; then
  teste_ok "nenhum lead abaixo do corte 60 está marcado como qualificado"
else
  teste_falha "lead com score < 60 marcado como qualificado (contagem=$q)"
fi
q="$(psql_q "select count(*) from \"Negocio\" where score is not null and score < 45 and subestado in ('qualificado','reavaliar')" || echo erro)"
if [ "$q" = "0" ]; then
  teste_ok "nenhum lead com score < 45 ficou em qualificado/reavaliar"
else
  teste_falha "lead com score < 45 em faixa errada (contagem=$q)"
fi

q="$(psql_q "select count(*) from \"Negocio\" where \"scoreDetalhe\" is not null and (\"scoreDetalhe\"::jsonb->'presenca'->>'status') = 'proprio_ativo' and not (score = 0 and subestado = 'descartado' and etapa = 'DESCARTADO')" || echo erro)"
if [ "$q" = "0" ]; then
  teste_ok "todo lead com site próprio ativo está DESCARTADO com score 0 (hard-stop)"
else
  teste_falha "lead com site próprio ativo fora do hard-stop (contagem=$q)"
fi
q="$(psql_q "select count(*) from \"Negocio\" where \"scoreDetalhe\" is not null and (\"scoreDetalhe\"::jsonb->'presenca'->>'status') = 'proprio_ativo' and coalesce(\"scoreDetalhe\"::jsonb->'apollo'->>'usado', 'false') = 'true'" || echo erro)"
if [ "$q" = "0" ]; then
  teste_ok "hard-stop não acionou Apollo"
else
  teste_falha "lead com site próprio ativo acionou Apollo (contagem=$q)"
fi
q="$(psql_q "select count(*) from \"Negocio\" where \"scoreDetalhe\" is not null and (\"scoreDetalhe\"::jsonb->'detalhe'->>'bonusMx') = '10' and subestado = 'descartado'" || echo erro)"
if [ "$q" = "0" ]; then
  teste_ok "lead com bônus MX não foi descartado"
else
  teste_falha "lead com bônus MX descartado (contagem=$q)"
fi
bonus_mx="$(psql_q "select count(*) from \"Negocio\" where \"scoreDetalhe\" is not null and (\"scoreDetalhe\"::jsonb->'detalhe'->>'bonusMx') = '10'" || echo 0)"
teste_info "leads com bônus MX pontuados: ${bonus_mx:-0}"

secao "Cota do Apollo"
APOLLO_LIMITE="${APOLLO_LIMITE_MES:-75}"
if awk -v l="$APOLLO_LIMITE" 'BEGIN { exit !(l > 0 && l <= 75) }'; then
  teste_ok "APOLLO_LIMITE_MES=${APOLLO_LIMITE} (dentro dos 75 créditos gratuitos)"
else
  teste_falha "APOLLO_LIMITE_MES=${APOLLO_LIMITE} maior que 75 ou inválido"
fi
apollo_mes="$(psql_q "select coalesce((select valor from sidecar_counters where chave = 'apollo:' || to_char(now() at time zone 'utc', 'YYYY-MM')), 0)" || echo 0)"
if [[ "$apollo_mes" =~ ^[0-9]+$ ]] && [ "$apollo_mes" -le "$APOLLO_LIMITE" ]; then
  teste_ok "créditos Apollo usados no mês: ${apollo_mes}/${APOLLO_LIMITE}"
else
  teste_falha "créditos Apollo usados (${apollo_mes}) passaram do limite (${APOLLO_LIMITE})"
fi

teste_finalizar "$FASE"
