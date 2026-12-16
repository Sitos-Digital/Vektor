#!/usr/bin/env bash
# Fase 7 — Métricas e monitoramento.
#
# Uso: bash scripts/test-fase-07.sh   (ou make test-fase-7)
# Este script sempre executa antes as Fases 1 a 6.
set -Eeuo pipefail
source "$(dirname -- "${BASH_SOURCE[0]}")/lib/test-fase.sh"

FASE=7
titulo_fase "Fase 7 — Métricas e monitoramento"
rodar_dependencias "$FASE"
carregar_env

secao "Saúde do sidecar e workers"
if sidecar_http /health "$TESTE_TMP/health.json"; then
  if [ "$(json_campo "$TESTE_TMP/health.json" "ok")" = "true" ] && \
     [ "$(json_campo "$TESTE_TMP/health.json" "db")" = "ok" ]; then
    teste_ok "sidecar /health ok=true e db=ok"
  else
    teste_falha "sidecar /health sem ok/db"
  fi
  if grep -q '"llm"' "$TESTE_TMP/health.json"; then
    teste_ok "sidecar /health expõe estado de LLM"
  else
    teste_falha "sidecar /health sem estado de LLM"
  fi
else
  teste_falha "sidecar /health não respondeu 200"
fi
if sidecar_http /workers "$TESTE_TMP/workers.json"; then
  for worker in expansion enrichment media site-builder cadence maintenance llm-probe; do
    if grep -q "\"nome\":\"$worker\"" "$TESTE_TMP/workers.json"; then
      teste_ok "worker monitorado: $worker"
    else
      teste_falha "worker ausente em GET /workers: $worker"
    fi
  done
else
  teste_falha "não foi possível consultar GET /workers"
fi

secao "Métricas de funil e custo no banco"
leads_7d="$(psql_q "select count(*) from \"Negocio\" where \"criadoEm\" >= now() - interval '7 days'" || echo erro)"
if [[ "$leads_7d" =~ ^[0-9]+$ ]]; then
  teste_ok "métrica leads/dia (últimos 7 dias) consultável: $leads_7d leads"
else
  teste_falha "consulta de leads/dia falhou (resultado=$leads_7d)"
fi
taxa_resposta="$(psql_q "select coalesce(round(100.0 * count(*) filter (where status = 'respondeu') / nullif(count(*), 0), 1), 0) from outreach_touches where canal = 'email' and enviado_em is not null" || echo erro)"
if [[ "$taxa_resposta" =~ ^[0-9.]+$ ]]; then
  teste_ok "taxa de resposta por canal consultável (e-mail: ${taxa_resposta}%)"
else
  teste_falha "consulta de taxa de resposta falhou (resultado=$taxa_resposta)"
fi
bounce_rate="$(psql_q "select coalesce(round(100.0 * count(*) filter (where status in ('bounce_hard','bounce_soft')) / nullif(count(*), 0), 1), 0) from outreach_touches where canal = 'email' and enviado_em is not null" || echo erro)"
if [[ "$bounce_rate" =~ ^[0-9.]+$ ]]; then
  teste_ok "taxa de bounce consultável (e-mail: ${bounce_rate}%)"
else
  teste_falha "consulta de bounce rate falhou (resultado=$bounce_rate)"
fi
previa_ativa="$(psql_q "select count(*) from \"Previa\" where \"linkPublico\" is not null and status <> 'DESCARTADA' and (\"expiraEm\" is null or \"expiraEm\" > now())" || echo erro)"
if [[ "$previa_ativa" =~ ^[0-9]+$ ]]; then
  teste_ok "métrica de prévias ativas consultável: $previa_ativa"
else
  teste_falha "consulta de prévias ativas falhou (resultado=$previa_ativa)"
fi
vencidas="$(psql_q "select count(*) from \"Previa\" where \"expiraEm\" < now() and \"linkPublico\" is not null and status <> 'DESCARTADA'" || echo erro)"
if [ "$vencidas" = "0" ]; then
  teste_ok "nenhuma prévia vencida continua publicada"
else
  teste_falha "há prévia vencida publicada (contagem=$vencidas)"
fi

llm_total="$(psql_q "select count(*) from llm_calls" || echo erro)"
if [[ "$llm_total" =~ ^[0-9]+$ ]]; then
  teste_ok "contabilidade de LLM consultável ($llm_total chamadas registradas)"
else
  teste_falha "consulta de llm_calls falhou (resultado=$llm_total)"
fi
q="$(psql_q "select count(*) from llm_calls where provedor is null or btrim(provedor) = '' or modelo is null or btrim(modelo) = '' or custo_usd < 0 or tokens_in < 0 or tokens_out < 0" || echo erro)"
if [ "$q" = "0" ]; then
  teste_ok "toda chamada de LLM tem provedor/modelo e custo/tokens não negativos"
else
  teste_falha "llm_calls com provedor/modelo/custo inválido (contagem=$q)"
fi
BUDGET="${LLM_LEAD_BUDGET_BRL:-2}"
RATE="${USD_BRL_RATE:-5.5}"
if awk -v b="$BUDGET" 'BEGIN { exit !(b > 0 && b <= 2) }' && awk -v r="$RATE" 'BEGIN { exit !(r > 0) }'; then
  estourados="$(psql_q "select count(*) from (select lead_id, sum(custo_usd) as total from llm_calls where lead_id is not null group by lead_id) t where t.total::numeric * ${RATE}::numeric > ${BUDGET}::numeric" || echo erro)"
  custo_mes="$(psql_q "select coalesce(round(sum(custo_usd)::numeric * ${RATE}::numeric, 2), 0) from llm_calls where criado_em >= date_trunc('month', now())" || echo erro)"
  if [ "$estourados" = "0" ]; then
    teste_ok "custo por lead respeita o teto de R\$ ${BUDGET}; custo do mês: R\$ ${custo_mes}"
  else
    teste_falha "$estourados lead(s) com custo de LLM acima de R\$ ${BUDGET}"
  fi
else
  teste_falha "orçamento/câmbio de LLM inválidos (LLM_LEAD_BUDGET_BRL=$BUDGET, USD_BRL_RATE=$RATE)"
fi
apollo_mes="$(psql_q "select coalesce((select valor from sidecar_counters where chave = 'apollo:' || to_char(now() at time zone 'utc', 'YYYY-MM')), 0)" || echo erro)"
if [[ "$apollo_mes" =~ ^[0-9]+$ ]]; then
  teste_ok "contador mensal do Apollo consultável: ${apollo_mes}/75"
else
  teste_falha "consulta do contador Apollo falhou (resultado=$apollo_mes)"
fi

secao "Rastreamento de prévias e eventos"
abriu="$(psql_q "select count(*) from \"EventoPrevia\" e where exists (select 1 from jsonb_each_text(to_jsonb(e)) kv where lower(kv.value) = 'abriu')" || echo erro)"
clique="$(psql_q "select count(*) from \"EventoPrevia\" e where exists (select 1 from jsonb_each_text(to_jsonb(e)) kv where lower(kv.value) = 'clique')" || echo erro)"
if [[ "$abriu" =~ ^[0-9]+$ ]] && [ "$abriu" -ge 1 ]; then
  teste_ok "EventoPrevia registra abertura (ABRIU=$abriu)"
else
  teste_falha "nenhum evento ABRIU em EventoPrevia (contagem=$abriu)"
fi
if [[ "$clique" =~ ^[0-9]+$ ]] && [ "$clique" -ge 1 ]; then
  teste_ok "EventoPrevia registra clique (CLIQUE=$clique)"
else
  teste_falha "nenhum evento CLIQUE em EventoPrevia (contagem=$clique)"
fi

secao "Rotas de métricas e pós-venda da API"
for rota in /api/v1/custos /api/v1/cobrancas /api/v1/clientes; do
  status="$(api_pedido GET "$rota" "" "$TESTE_TMP/$(echo "$rota" | tr '/' '_').json")"
  if [ "$status" = "200" ]; then
    teste_ok "GET $rota respondeu 200"
  else
    teste_falha "GET $rota retornou HTTP $status"
  fi
done
for tabela in Site SiteChecagem; do
  existe="$(psql_q "select case when to_regclass('public.\"${tabela}\"') is null then 'nao' else 'sim' end" || echo erro)"
  if [ "$existe" = "sim" ]; then
    teste_ok "tabela de monitoramento existe: $tabela"
  else
    teste_falha "tabela de monitoramento ausente: $tabela"
  fi
done

secao "Observabilidade da VPS e alertas"
if servico_rodando beszel; then
  cid_beszel="$(docker compose ps -q beszel | head -n 1)"
  saude_beszel="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}sem-healthcheck{{end}}' "$cid_beszel" 2>/dev/null || echo desconhecido)"
  if [ "$saude_beszel" = "healthy" ] || [ "$saude_beszel" = "sem-healthcheck" ]; then
    teste_ok "Beszel rodando ($saude_beszel)"
  else
    teste_falha "Beszel com healthcheck $saude_beszel"
  fi
else
  teste_falha "container do Beszel não está rodando"
fi
if servico_rodando uptime-kuma; then
  teste_ok "Uptime Kuma rodando"
else
  teste_pula "Uptime Kuma não está rodando (profile monitoring opcional)"
fi
if [ -n "${TELEGRAM_BOT_TOKEN:-}" ] && [ -n "${TELEGRAM_CHAT_ID:-}" ]; then
  teste_ok "TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID configurados"
else
  teste_falha "variáveis do Telegram vazias no .env"
fi
for doc in docs/runbook.md docs/alerts.md; do
  if [ -s "$ROOT/$doc" ]; then
    teste_ok "documento de operação/alerta presente: $doc"
  else
    teste_falha "documento ausente ou vazio: $doc"
  fi
done

ID_COMPOSE="$(docker compose ps -q 2>/dev/null || true)"
RAM_ATUAL="$(docker stats --no-stream --format '{{.MemUsage}}' $ID_COMPOSE 2>/dev/null | awk '
  {
    split($0, a, " / ");
    v = a[1]; gsub(/ /, "", v);
    if (v ~ /GiB$/) { sub(/GiB$/, "", v); mb = v * 1024 }
    else if (v ~ /MiB$/) { sub(/MiB$/, "", v); mb = v }
    else if (v ~ /KiB$/) { sub(/KiB$/, "", v); mb = v / 1024 }
    else if (v ~ /B$/) { sub(/B$/, "", v); mb = v / 1048576 }
    else mb = 0;
    total += mb;
  }
  END { printf "%.0f", total }
' || true)"
RAM_ATUAL="${RAM_ATUAL:-0}"
LIMITE_PICO_MB="${VEKTOR_RAM_PICO_MB:-3500}"
if awk -v u="$RAM_ATUAL" -v l="$LIMITE_PICO_MB" 'BEGIN { exit !(u <= l) }'; then
  teste_ok "containers da stack usam ${RAM_ATUAL} MB agora (limite de pico ${LIMITE_PICO_MB} MB)"
else
  teste_falha "containers da stack usam ${RAM_ATUAL} MB, acima do limite de pico de ${LIMITE_PICO_MB} MB"
fi
if [ -r /proc/meminfo ]; then
  RAM_HOST="$(awk '/MemTotal/ {t=$2} /MemAvailable/ {a=$2} END {printf "%.0f", (t-a)/1024}' /proc/meminfo)"
  teste_info "RAM do host em uso: ${RAM_HOST} MB"
fi
if command -v df >/dev/null 2>&1; then
  USO_DISCO="$(df -P / | awk 'NR==2 {gsub(/%/, "", $5); print $5}')"
  if [[ "$USO_DISCO" =~ ^[0-9]+$ ]] && [ "$USO_DISCO" -lt 85 ]; then
    teste_ok "disco da raiz em ${USO_DISCO}% (< 85%)"
  else
    teste_falha "disco da raiz em ${USO_DISCO}% (limite 85%)"
  fi
fi
if bash "$ROOT/scripts/healthcheck.sh" >"$TESTE_TMP/healthcheck.log" 2>&1; then
  teste_ok "scripts/healthcheck.sh (make health) concluiu sem falhas"
else
  teste_falha "healthcheck falhou: $(tail -n 6 "$TESTE_TMP/healthcheck.log" | tr '\n' ' ' | cut -c1-400)"
fi

teste_finalizar "$FASE"
