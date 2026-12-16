#!/usr/bin/env bash
# Fase 4 — Copy de prospecção (canal disponível, dados do lead, histórico e lista negra).
#
# Uso: bash scripts/test-fase-04.sh   (ou make test-fase-4)
# Este script sempre executa antes as Fases 1 a 3.
set -Eeuo pipefail
source "$(dirname -- "${BASH_SOURCE[0]}")/lib/test-fase.sh"

FASE=4
titulo_fase "Fase 4 — Copy de prospecção por canal"
rodar_dependencias "$FASE"
carregar_env

secao "Skill de copy e worker de cadência"
if [ -s "$ROOT/skills/vektor-copy-multicanal/SKILL.md" ]; then
  teste_ok "skill vektor-copy-multicanal presente"
else
  teste_falha "skill vektor-copy-multicanal ausente"
fi
if grep -q 'outreach_touches' "$ROOT/skills/vektor-copy-multicanal/SKILL.md" && \
   grep -q 'lista-negra' "$ROOT/skills/vektor-copy-multicanal/SKILL.md" && \
   grep -qi '350' "$ROOT/skills/vektor-copy-multicanal/SKILL.md"; then
  teste_ok "SKILL de copy exige histórico outreach_touches, lista negra e limite de 350 caracteres"
else
  teste_falha "SKILL de copy não contém as regras esperadas (histórico/lista negra/limite)"
fi
if sidecar_http /workers "$TESTE_TMP/workers.json"; then
  if grep -q '"nome":"cadence"' "$TESTE_TMP/workers.json"; then
    teste_ok "worker cadence registrado (consumidor da copy)"
  else
    teste_falha "worker cadence ausente em GET /workers"
  fi
fi

secao "Geração de copy por canal (com Faro mockado e fallback sem LLM)"
if docker compose exec -T sidecar node --input-type=module \
  < "$ROOT/scripts/test-apoio/fase-04-copy.mjs" >"$TESTE_TMP/fase4-node.log" 2>&1; then
  teste_ok "e-mail D0/F1/F2, WhatsApp e Instagram usam dados do lead; lista negra consultada e bloqueio funciona"
else
  teste_falha "teste de copy falhou: $(tail -n 8 "$TESTE_TMP/fase4-node.log" | tr '\n' ' ' | cut -c1-500)"
fi

secao "Lista negra e copy persistida no banco/API"
status="$(api_pedido POST /api/v1/lista-negra/checar '{"texto":"Olá, teste automático da lista negra"}' "$TESTE_TMP/lista-negra.json")"
if [ "$status" = "200" ]; then
  teste_ok "POST /api/v1/lista-negra/checar respondeu 200"
else
  teste_falha "POST /api/v1/lista-negra/checar retornou HTTP $status"
fi
status="$(api_pedido GET /api/v1/lista-negra "" "$TESTE_TMP/lista-negra-get.json")"
if [ "$status" = "200" ]; then
  teste_ok "GET /api/v1/lista-negra respondeu 200"
else
  teste_falha "GET /api/v1/lista-negra retornou HTTP $status"
fi

q="$(psql_q "select count(*) from instagram_queue where texto is null or btrim(texto) = ''" || echo erro)"
if [ "$q" = "0" ]; then
  teste_ok "todo item da fila Instagram tem copy preenchida"
else
  teste_falha "item da fila Instagram sem copy (contagem=$q)"
fi
q="$(psql_q "select count(*) from instagram_queue where print_url is null or btrim(print_url) = ''" || echo erro)"
if [ "$q" = "0" ]; then
  teste_ok "todo item da fila Instagram tem print/link da prévia"
else
  teste_falha "item da fila Instagram sem print/link (contagem=$q)"
fi
q="$(psql_q "select count(*) from instagram_queue where length(texto) > 350" || echo erro)"
if [ "$q" = "0" ]; then
  teste_ok "nenhuma copy de Instagram passa de 350 caracteres"
else
  teste_falha "copy de Instagram acima de 350 caracteres (contagem=$q)"
fi
q="$(psql_q "select count(*) from outreach_touches where canal = 'email' and enviado_em is not null and (corpo is null or btrim(corpo) = '')" || echo erro)"
if [ "$q" = "0" ]; then
  teste_ok "todo toque de e-mail enviado guarda o corpo da copy em outreach_touches"
else
  teste_falha "toque de e-mail sem corpo persistido (contagem=$q)"
fi
q="$(psql_q "select count(*) from \"Negocio\" where coalesce(email, '') <> '' or coalesce(whatsapp, '') <> '' or coalesce(instagram, '') <> ''" || echo erro)"
if [[ "$q" =~ ^[0-9]+$ ]] && [ "$q" -ge 1 ]; then
  teste_ok "há leads com canal de contato disponível para a copy ($q)"
else
  teste_falha "nenhum lead com canal de contato (email/whatsapp/instagram) no banco"
fi

teste_finalizar "$FASE"
