#!/usr/bin/env bash
# Fase 5 — Envio de e-mail e WhatsApp (mock do Faro + email catcher SMTP).
#
# Uso: bash scripts/test-fase-05.sh   (ou make test-fase-5)
# Este script sempre executa antes as Fases 1 a 4.
set -Eeuo pipefail
source "$(dirname -- "${BASH_SOURCE[0]}")/lib/test-fase.sh"

FASE=5
titulo_fase "Fase 5 — Envio de e-mails e mensagens WhatsApp"
rodar_dependencias "$FASE"
carregar_env

secao "Worker de cadência e estado do motor"
if sidecar_http /workers "$TESTE_TMP/workers.json"; then
  if grep -q '"nome":"cadence"' "$TESTE_TMP/workers.json"; then
    teste_ok "worker cadence registrado no sidecar"
  else
    teste_falha "worker cadence ausente em GET /workers"
  fi
else
  teste_falha "não foi possível consultar GET /workers"
fi
if sidecar_http /health "$TESTE_TMP/health.json"; then
  if [ "$(json_campo "$TESTE_TMP/health.json" "dryRun")" = "false" ]; then
    teste_ok "sidecar fora de dry-run (envio habilitado)"
  else
    teste_falha "sidecar em SIDECAR_DRY_RUN=1; envio bloqueado"
  fi
fi

secao "Envio com email catcher SMTP e mock HTTP do Faro"
if docker compose exec -T -e SIDECAR_DRY_RUN=0 sidecar node --input-type=module \
  < "$ROOT/scripts/test-apoio/fase-05-envio.mjs" >"$TESTE_TMP/fase5-node.log" 2>&1; then
  teste_ok "EmailEngine enviou via SMTP para o catcher (headers/opt-out/corpo), caixas respeitam limite diário, supressão bloqueia e FaroClient chamou o mock de WhatsApp"
else
  teste_falha "teste de envio falhou: $(tail -n 10 "$TESTE_TMP/fase5-node.log" | tr '\n' ' ' | cut -c1-600)"
fi

secao "Invariantes de envio em outreach_touches"
q="$(psql_q "select count(*) from outreach_touches where canal not in ('email','whatsapp','instagram') or tentativa_tipo not in ('D0','F1','F2','MANUAL') or status not in ('enviado','respondeu','bounce_hard','bounce_soft','optout')" || echo erro)"
if [ "$q" = "0" ]; then
  teste_ok "canal, tentativa e status dos toques são válidos"
else
  teste_falha "outreach_touches com canal/tentativa/status inválido (contagem=$q)"
fi
q="$(psql_q "select count(*) from outreach_touches where canal = 'email' and enviado_em is not null and (dia_semana_envio is null or dia_semana_envio not between 0 and 6 or hora_envio is null or hora_envio !~ '^[0-9]{2}:[0-9]{2}\$')" || echo erro)"
if [ "$q" = "0" ]; then
  teste_ok "todo toque de e-mail enviado tem dia da semana e hora (HH:MM)"
else
  teste_falha "toques de e-mail sem dia/hora válidos (contagem=$q)"
fi
q="$(psql_q "select count(*) from outreach_touches where canal = 'email' and enviado_em is not null and (caixa is null or btrim(caixa) = '')" || echo erro)"
if [ "$q" = "0" ]; then
  teste_ok "todo toque de e-mail enviado registra a caixa remetente (sticky sender)"
else
  teste_falha "toque de e-mail sem caixa remetente (contagem=$q)"
fi
q="$(psql_q "select count(*) from outreach_touches where status = 'respondeu' and respondeu_em is null" || echo erro)"
if [ "$q" = "0" ]; then
  teste_ok "toque respondido tem respondeu_em preenchido"
else
  teste_falha "toque respondido sem respondeu_em (contagem=$q)"
fi
enviados="$(psql_q "select count(*) from outreach_touches where enviado_em is not null" || echo 0)"
teste_info "toques enviados registrados no banco: ${enviados:-0}"

teste_finalizar "$FASE"
