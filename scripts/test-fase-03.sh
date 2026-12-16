#!/usr/bin/env bash
# Fase 3 — Geração do site (mídia/SVG, skills, Agente de Site, auditoria e prévia).
#
# Uso: bash scripts/test-fase-03.sh   (ou make test-fase-3)
# Este script sempre executa antes as Fases 1 e 2.
set -Eeuo pipefail
source "$(dirname -- "${BASH_SOURCE[0]}")/lib/test-fase.sh"

FASE=3
titulo_fase "Fase 3 — Geração do site e prévia"
rodar_dependencias "$FASE"
carregar_env

secao "Workers de mídia/site e configuração de LLM"
if sidecar_http /workers "$TESTE_TMP/workers.json"; then
  for worker in media site-builder; do
    if grep -q "\"nome\":\"$worker\"" "$TESTE_TMP/workers.json"; then
      teste_ok "worker registrado: $worker"
    else
      teste_falha "worker ausente em GET /workers: $worker"
    fi
  done
else
  teste_falha "não foi possível consultar GET /workers"
fi
if sidecar_http /health "$TESTE_TMP/health.json"; then
  if [ "$(json_campo "$TESTE_TMP/health.json" "dryRun")" = "false" ]; then
    teste_ok "sidecar fora de dry-run (geração de site habilitada)"
  else
    teste_falha "sidecar em SIDECAR_DRY_RUN=1; mídia/site não rodam"
  fi
fi
if docker compose exec -T sidecar node -e '
  const ok = Boolean(process.env.OPENROUTER_API_KEY || process.env.OPENCODE_API_KEY);
  console.log(ok ? "sim" : "nao");
' | grep -qx sim; then
  teste_ok "há chave de LLM configurada no sidecar"
else
  teste_falha "nenhuma chave de LLM (OPENROUTER_API_KEY/OPENCODE_API_KEY) no sidecar"
fi
if [ "${SIDECAR_DRY_RUN:-0}" = "0" ] || [ "${SIDECAR_DRY_RUN:-}" = "false" ]; then
  teste_ok "SIDECAR_DRY_RUN desligado no .env"
else
  teste_falha "SIDECAR_DRY_RUN=${SIDECAR_DRY_RUN:-vazio} no .env"
fi

secao "Skills do gerador de site (ui-craft e lp-aida-high-conversion)"
for arquivo in \
  skills/ui-craft/SKILL.md \
  skills/ui-craft/references/ux-checklist.md \
  skills/ui-craft/references/themes.md \
  skills/ui-craft/references/anti-slop.md \
  skills/lp-aida-high-conversion/SKILL.md; do
  if [ -s "$ROOT/$arquivo" ]; then
    teste_ok "skill presente: $arquivo"
  else
    teste_falha "skill ausente ou vazia: $arquivo"
  fi
done
if grep -qi 'anti-slop' "$ROOT/skills/ui-craft/SKILL.md" && \
   grep -qi 'AIDA' "$ROOT/skills/lp-aida-high-conversion/SKILL.md"; then
  teste_ok "ui-craft e lp-aida-high-conversion são as skills de geração do site"
else
  teste_falha "skills ui-craft/lp-aida-high-conversion sem as regras esperadas"
fi

status="$(api_pedido GET "/api/v1/skills?conteudo=1" "" "$TESTE_TMP/skills.json")"
SLUGS_LOCAIS="$(cd "$ROOT/skills" && for d in */; do [ -f "$d/SKILL.md" ] && basename "$d"; done | paste -sd, -)"
if [ "$status" = "200" ] && docker compose exec -T -e SLUGS="$SLUGS_LOCAIS" sidecar node --input-type=module -e '
  let s = "";
  process.stdin.on("data", (d) => { s += d; }).on("end", () => {
    try {
      const j = JSON.parse(s);
      const skills = Array.isArray(j) ? j : (j.skills || j.lista || []);
      const slugs = (process.env.SLUGS || "").split(",").map((x) => x.trim()).filter(Boolean);
      const problemas = [];
      for (const slug of slugs) {
        const n = skills.filter((x) => (x.slug || x.nome) === slug).length;
        if (n !== 1) problemas.push(slug + "=" + n);
      }
      if (problemas.length) { console.error(problemas.join(", ")); process.exit(1); }
    } catch (e) { console.error(String(e)); process.exit(1); }
  });
' < "$TESTE_TMP/skills.json"; then
  teste_ok "todas as skills do repo estão no Faro sem duplicar slug"
else
  teste_falha "skills do repo ausentes/duplicadas no Faro (HTTP $status)"
fi

secao "Invariantes de mídia"
q="$(psql_q "select count(*) from lead_media where categoria not in ('logo','simbolo','pessoas','local','produto_ou_servico')" || echo erro)"
if [ "$q" = "0" ]; then
  teste_ok "toda imagem em lead_media tem uma das 5 categorias válidas"
else
  teste_falha "lead_media tem categoria inválida (contagem=$q)"
fi
q="$(psql_q "select count(*) from lead_media where svg_otimizado is not null and categoria not in ('logo','simbolo')" || echo erro)"
if [ "$q" = "0" ]; then
  teste_ok "SVG só existe para logo/simbolo"
else
  teste_falha "há SVG em categoria diferente de logo/simbolo (contagem=$q)"
fi
q="$(psql_q "select count(*) from lead_media where categoria = 'pessoas' and aprovado = true" || echo erro)"
if [ "$q" = "0" ]; then
  teste_ok "nenhuma imagem de pessoas está aprovada para publicação"
else
  teste_falha "há imagem de pessoas aprovada (contagem=$q)"
fi

secao "Lock global do Chromium (advisory lock)"
chave_sidecar="$(docker compose exec -T sidecar node --input-type=module -e 'import { CHROMIUM_LOCK_KEY } from "./dist/lib/chromium-lock.js"; process.stdout.write(String(CHROMIUM_LOCK_KEY));' 2>/dev/null || echo erro)"
if [ "$chave_sidecar" = "1447381844" ]; then
  teste_ok "CHROMIUM_LOCK_KEY do sidecar = 1447381844 (0x56454b54)"
else
  teste_falha "CHROMIUM_LOCK_KEY do sidecar inesperada: $chave_sidecar"
fi
if grep -q '56454b54' "$ROOT/patches/faro/0003-rastro-advisory-lock.patch" && \
   grep -q 'pg_try_advisory_lock' "$ROOT/patches/faro/0003-rastro-advisory-lock.patch"; then
  teste_ok "patch do rastro usa a mesma chave e pg_try_advisory_lock"
else
  teste_falha "patch 0003 do rastro não corresponde à chave do sidecar"
fi
if [ -f "$ROOT/vendor/faro/servicos/rastro/src/chromium-lock.ts" ]; then
  if grep -q '0x56454b54' "$ROOT/vendor/faro/servicos/rastro/src/chromium-lock.ts"; then
    teste_ok "vendor/faro/servicos/rastro usa a chave compartilhada"
  else
    teste_falha "vendor/faro/servicos/rastro/src/chromium-lock.ts sem a chave 0x56454b54"
  fi
fi

docker compose exec -T postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -q \
  -c "select pg_advisory_lock(1447381844); select pg_sleep(3);" >"$TESTE_TMP/lock-holder.log" 2>&1 &
lock_pid=$!
registrar_limpeza "kill $lock_pid 2>/dev/null || true"
sleep 1.2
tentativa="$(psql_q "select pg_try_advisory_lock(1447381844)" || echo erro)"
if [ "$tentativa" = "f" ]; then
  teste_ok "segunda sessão não adquiriu o lock enquanto a primeira segurava (serialização)"
else
  teste_falha "lock do Chromium não bloqueou segunda sessão (pg_try_advisory_lock=$tentativa)"
fi
wait "$lock_pid" 2>/dev/null || true
tentativa_livre="$(psql_q "select pg_try_advisory_lock(1447381844)" || echo erro)"
if [ "$tentativa_livre" = "t" ]; then
  psql_exec "select pg_advisory_unlock(1447381844)" || true
  teste_ok "lock é liberado após a sessão da primeira terminar"
else
  teste_falha "lock não foi liberado após o término da primeira sessão (resultado=$tentativa_livre)"
fi

secao "Prévia publicada: resposta, noindex, responsividade e rastreamento"
preview_url="$(psql_q "select \"linkPublico\" from \"Previa\" where \"linkPublico\" is not null and status <> 'DESCARTADA' and (\"expiraEm\" is null or \"expiraEm\" > now()) order by \"publicadaEm\" desc nulls last, \"criadoEm\" desc limit 1" || true)"
if [ -n "$preview_url" ] && [[ "$preview_url" =~ ^https?:// ]]; then
  teste_ok "prévia ativa encontrada para o teste: $preview_url"
  if ! resultado_curl="$(curl -sS --max-time 20 -D "$TESTE_TMP/preview-headers.txt" -o "$TESTE_TMP/preview.html" -w '%{http_code} %{time_total}' "$preview_url" 2>"$TESTE_TMP/curl-preview.err")"; then
    resultado_curl="${resultado_curl:-000 0}"
  fi
  resultado_curl="$(printf '%s' "$resultado_curl" | head -n 1)"
  status_preview="${resultado_curl%% *}"
  tempo_preview="${resultado_curl##* }"
  if [ "$status_preview" = "200" ]; then
    teste_ok "prévia respondeu HTTP 200"
  else
    teste_falha "prévia retornou HTTP $status_preview: $(tr '\n' ' ' < "$TESTE_TMP/curl-preview.err" | cut -c1-200)"
  fi
  if awk -v t="$tempo_preview" 'BEGIN { exit !(t > 0 && t < 2.0) }'; then
    teste_ok "prévia respondeu em ${tempo_preview}s (< 2s)"
  else
    teste_falha "prévia demorou ${tempo_preview}s (alvo < 2s)"
  fi
  if grep -qiE '^x-robots-tag:[[:space:]]*.*noindex' "$TESTE_TMP/preview-headers.txt"; then
    teste_ok "prévia tem header X-Robots-Tag: noindex"
  else
    teste_falha "prévia sem header X-Robots-Tag: noindex"
  fi
  if grep -qiE "<script[^>]+src=[\"']https?://" "$TESTE_TMP/preview.html" || \
     grep -qiE "<link[^>]+href=[\"']https?://" "$TESTE_TMP/preview.html"; then
    teste_falha "HTML da prévia contém <script>/<link> externo não permitido"
  else
    teste_ok "HTML da prévia não carrega script/link externo via CDN"
  fi

  eventos_antes="$(psql_q 'select count(*) from "EventoPrevia"' || echo erro)"
  visitou_preview=0
  if [ "${VEKTOR_TESTE_PULAR_PLAYWRIGHT:-0}" = "1" ]; then
    teste_pula "checagem Playwright 1440/375 pulada por VEKTOR_TESTE_PULAR_PLAYWRIGHT=1"
  else
    if PREVIEW_URL="$preview_url" docker compose exec -T -e PREVIEW_URL="$preview_url" sidecar node --input-type=module \
      < "$ROOT/scripts/test-apoio/fase-03-preview.mjs" >"$TESTE_TMP/playwright.log" 2>&1; then
      teste_ok "Playwright (sob advisory lock) validou 1440px e 375px sem overflow horizontal"
      visitou_preview=1
    else
      teste_falha "Playwright reprovou a prévia em 1440px/375px: $(tail -n 5 "$TESTE_TMP/playwright.log" | tr '\n' ' ' | cut -c1-400)"
    fi
  fi
  if [ "$visitou_preview" = "1" ]; then
    eventos_depois="$eventos_antes"
    for _tentativa in 1 2 3 4 5; do
      sleep 1
      eventos_depois="$(psql_q 'select count(*) from "EventoPrevia"' || echo erro)"
      if [[ "$eventos_antes" =~ ^[0-9]+$ ]] && [[ "$eventos_depois" =~ ^[0-9]+$ ]] && [ "$eventos_depois" -gt "$eventos_antes" ]; then
        break
      fi
    done
    if [[ "$eventos_antes" =~ ^[0-9]+$ ]] && [[ "$eventos_depois" =~ ^[0-9]+$ ]] && [ "$eventos_depois" -gt "$eventos_antes" ]; then
      teste_ok "visita à prévia registrou evento em EventoPrevia (${eventos_antes} → ${eventos_depois})"
    else
      teste_falha "visita à prévia não registrou novo EventoPrevia (antes=$eventos_antes, depois=$eventos_depois)"
    fi
  else
    teste_pula "evento de abertura/clique não verificado porque a visita Playwright não rodou"
  fi
else
  teste_falha "nenhuma prévia publicada ativa encontrada em Previa.linkPublico"
fi

secao "Modelos e custo de LLM"
q="$(psql_q "select count(*) from \"Previa\" p left join \"Modelo\" m on m.id = p.\"modeloId\" where m.id is null" || echo erro)"
if [ "$q" = "0" ]; then
  teste_ok "toda prévia referencia um Modelo existente"
else
  teste_falha "prévias sem Modelo válido (contagem=$q)"
fi
q="$(psql_q "select count(*) from llm_calls where status not in ('ok','erro','fallback','parse_falhou') or custo_usd < 0 or tokens_in < 0 or tokens_out < 0" || echo erro)"
if [ "$q" = "0" ]; then
  teste_ok "registro de llm_calls tem status e custos/tokens válidos"
else
  teste_falha "llm_calls com status/custo inválido (contagem=$q)"
fi
BUDGET="${LLM_LEAD_BUDGET_BRL:-2}"
RATE="${USD_BRL_RATE:-5.5}"
if awk -v b="$BUDGET" 'BEGIN { exit !(b > 0 && b <= 2) }' && awk -v r="$RATE" 'BEGIN { exit !(r > 0) }'; then
  estourados="$(psql_q "select count(*) from (select lead_id, sum(custo_usd) as total from llm_calls where lead_id is not null group by lead_id) t where t.total::numeric * ${RATE}::numeric > ${BUDGET}::numeric" || echo erro)"
  if [ "$estourados" = "0" ]; then
    teste_ok "nenhum lead estourou o teto de R\$ ${BUDGET} de LLM"
  else
    teste_falha "$estourados lead(s) com custo de LLM acima de R\$ ${BUDGET}"
  fi
else
  teste_falha "orçamento/câmbio de LLM inválidos (LLM_LEAD_BUDGET_BRL=$BUDGET, USD_BRL_RATE=$RATE)"
fi

teste_finalizar "$FASE"
