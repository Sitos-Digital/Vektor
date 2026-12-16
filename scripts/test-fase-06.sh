#!/usr/bin/env bash
# Fase 6 — Handler de resposta (e-mail/WhatsApp) e notificação.
#
# Uso: bash scripts/test-fase-06.sh   (ou make test-fase-6)
# Este script sempre executa antes as Fases 1 a 5.
set -Eeuo pipefail
source "$(dirname -- "${BASH_SOURCE[0]}")/lib/test-fase.sh"

FASE=6
titulo_fase "Fase 6 — Handler de resposta e notificação"
rodar_dependencias "$FASE"
carregar_env

secao "Handler de e-mail, hard bounce → WhatsApp e notificação (banco temporário + mocks)"
TEST_DB="faro_fase6_test_$$"
TEMP_URL="${DATABASE_URL%/*}/${TEST_DB}"
registrar_limpeza "docker compose exec -T postgres dropdb -U $(printf '%q' "$POSTGRES_USER") --force --if-exists $(printf '%q' "$TEST_DB")"
if docker compose exec -T postgres createdb -U "$POSTGRES_USER" -T template0 "$TEST_DB" >"$TESTE_TMP/createdb.log" 2>&1; then
  if docker compose exec -T -e DATABASE_URL="$TEMP_URL" sistema node scripts/db.mjs >"$TESTE_TMP/db-schema.log" 2>&1; then
    if docker compose exec -T -e DATABASE_URL="$TEMP_URL" sidecar node --input-type=module \
      < "$ROOT/scripts/test-apoio/fase-06-respostas.mjs" >"$TESTE_TMP/fase6-node.log" 2>&1; then
      teste_ok "resposta marca RESPONDEU/pausa, auto-resposta não pausa, hard bounce escala WhatsApp e alerta notifica/deduplica/resolve"
    else
      teste_falha "teste de respostas/notificação falhou: $(tail -n 10 "$TESTE_TMP/fase6-node.log" | tr '\n' ' ' | cut -c1-600)"
    fi
  else
    teste_falha "schema no banco temporário falhou: $(tail -n 5 "$TESTE_TMP/db-schema.log" | tr '\n' ' ' | cut -c1-300)"
  fi
  docker compose exec -T postgres dropdb -U "$POSTGRES_USER" --force --if-exists "$TEST_DB" >/dev/null 2>&1 || true
else
  teste_falha "não foi possível criar banco temporário $TEST_DB: $(tail -n 3 "$TESTE_TMP/createdb.log" | tr '\n' ' ' | cut -c1-200)"
fi

secao "Endpoints de conversas do Faro (WhatsApp)"
for rota in /api/v1/conversas/novas /api/v1/conversas/travas; do
  status="$(api_pedido GET "$rota" "" "$TESTE_TMP/$(echo "$rota" | tr '/' '_').json")"
  if [ "$status" = "200" ]; then
    teste_ok "GET $rota respondeu 200"
  else
    teste_falha "GET $rota retornou HTTP $status"
  fi
done

secao "Invariantes de resposta e escalada no banco"
q="$(psql_q "select count(*) from outreach_touches t join \"Negocio\" n on n.id = t.negocio_id where t.status = 'respondeu' and n.etapa not in ('RESPONDEU','FECHADO')" || echo erro)"
if [ "$q" = "0" ]; then
  teste_ok "toque respondido sempre está em lead RESPONDEU/FECHADO"
else
  teste_falha "há toque respondido em lead fora de RESPONDEU/FECHADO (contagem=$q)"
fi
q="$(psql_q "select count(*) from \"Negocio\" where etapa = 'RESPONDEU' and coalesce(\"conversaPausada\", false) = false" || echo erro)"
if [ "$q" = "0" ]; then
  teste_ok "todo lead em RESPONDEU está com conversaPausada=true"
else
  teste_falha "lead em RESPONDEU sem conversaPausada=true (contagem=$q)"
fi
q="$(psql_q "select count(*) from (select distinct t.negocio_id from outreach_touches t join \"Negocio\" n on n.id = t.negocio_id where t.status = 'bounce_hard' and n.etapa not in ('DESCARTADO') and coalesce(n.subestado, '') not in ('whatsapp','fila_instagram','sem_resposta','optout','descartado','anonimizado') and not exists (select 1 from outreach_touches x where x.negocio_id = t.negocio_id and x.canal in ('whatsapp','instagram')) and not exists (select 1 from instagram_queue q where q.negocio_id = t.negocio_id)) x" || echo erro)"
if [ "$q" = "0" ]; then
  teste_ok "todo hard bounce tem escalada registrada (WhatsApp/Instagram/Fila)"
else
  teste_falha "hard bounce sem escalada registrada (contagem=$q)"
fi
bounces="$(psql_q "select count(*) from outreach_touches where status = 'bounce_hard'" || echo 0)"
teste_info "toques com bounce_hard registrados: ${bounces:-0}"

secao "Notificação no ambiente real"
if [ -n "${TELEGRAM_BOT_TOKEN:-}" ] && [ -n "${TELEGRAM_CHAT_ID:-}" ]; then
  teste_ok "TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID configurados"
else
  teste_falha "variáveis do Telegram vazias no .env"
fi
if [ -s "$ROOT/scripts/notify-telegram.sh" ]; then
  teste_ok "scripts/notify-telegram.sh presente"
else
  teste_falha "scripts/notify-telegram.sh ausente"
fi
if [ "${VEKTOR_TESTE_TELEGRAM:-0}" = "1" ]; then
  if bash "$ROOT/scripts/notify-telegram.sh" "Teste automático Fase 6 vektor $(date -u +%FT%TZ)" >"$TESTE_TMP/telegram.log" 2>&1; then
    teste_ok "mensagem de teste enviada ao Telegram real"
  else
    teste_falha "scripts/notify-telegram.sh falhou: $(tail -n 3 "$TESTE_TMP/telegram.log" | tr '\n' ' ' | cut -c1-300)"
  fi
else
  teste_pula "envio real ao Telegram pulado (use VEKTOR_TESTE_TELEGRAM=1 para enviar)"
fi
estado_alerta="$(psql_q "select case when to_regclass('public.alert_state') is null then 'nao' else 'sim' end" || echo erro)"
if [ "$estado_alerta" = "sim" ]; then
  teste_ok "tabela alert_state existe para dedup de alertas"
else
  teste_falha "tabela alert_state ausente"
fi

teste_finalizar "$FASE"
