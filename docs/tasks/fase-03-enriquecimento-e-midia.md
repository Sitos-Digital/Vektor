# Fase 3 — Expansão, enriquecimento e mídia

**Objetivo:** transformar candidatos em leads qualificados com contato validado e ativos visuais classificados — sem gastar cota nem LLM com lead ruim.

**Depende de:** Fase 2; Q4, Q6 e Q10 decididas (`docs/score.md`, advisory lock no Postgres, Apollo condicional com 75 créditos).

**Primeira célula:** `estetica × campo-mourao-pr` (D29). A coleta usa `perto: { lat, lng, raioKm: 50 }` para cobrir os municípios vizinhos.

> **Estado:** implementação inicial em `sidecar/src/workers/expansion.ts`,
> `enrichment.ts`, `media-svg.ts` e `sidecar/src/lib/{score,llm,models,clients}`.
> Score tem testes; APIs externas e Postgres ainda não foram homologados.

## Entregáveis

- [ ] `sidecar/src/lib/faro-client.ts` tipado sobre `docs/api-faro.md`.
- [ ] `workers/expansion.ts`: cobertura da fila; com menos de 5–7 dias, sorteia célula por Thompson sampling (quarentena respeitada) e chama `POST /api/v1/rastro` com `semSite: true`, `adicionar: true`, `limite ≤ 20`. Coleta vazia **não é erro**: marca a célula como esgotada e passa para a próxima, sem retry infinito.
- [ ] `workers/enrichment.ts`: OpenSERP para presença digital (`site_ativo` / `so_mx` / `sem_presenca`), score conforme `docs/score.md`, contador mensal de 75 créditos do Apollo, Apollo para `score ≥ 60` — ou `≥ 55` quando não há site (D39) — sem e-mail, sonda SMTP via micro-proxy.
- [ ] `workers/media-svg.ts`: imagens de Places e Instagram, classificação nas 5 categorias via **Qwen3.8 Omni Flash** (fallback GPT 6 Luna), vetorização só de `logo`/`simbolo` (remoção de fundo → vtracer/potrace → svgo), gravação em `lead_media`. Imagens de `pessoas` ficam arquivadas para contexto e **nunca** entram em prévia (D34).
- [ ] Decisões binárias/gate (site ativo? logo confiável?) via **Jev 1.14**, não por chat.
- [ ] `sidecar/src/lib/llm.ts` + `models.ts` com cadeia de fallback, circuit breaker por provedor, sonda de 5 min e registro em `llm_calls` (ver `docs/models.md` e `docs/alerts.md`).
- [ ] `sidecar/src/lib/score.ts` implementando `docs/score.md` (pesos, tetos, hard-stop, bandas) com `SCORE_VERSAO`, e teste unitário cobrindo **todos** os casos da tabela.
- [ ] Fixtures/mocks de Places, OpenSERP, Apollo, SMTP e LLM; testes de dedupe e classificadores.
- [ ] Log JSON por lead com o motivo de cada decisão.

## Fora de escopo

HTML, Playwright, publicação, cadência.

## Critério de pronto

1. 10 leads de uma célula terminam em `qualificado`, `reavaliar` ou `descartado`, com motivo legível.
2. Lead com site ativo nunca recebe chamada de Apollo nem de SMTP (contagem nos mocks prova).
3. Lead só com MX é pontuado como bônus e não é descartado.
4. O mesmo `place_id` coletado duas vezes não cria duplicata (o Faro já deduplica por `placeId` — confirme na API, não no banco).
5. Toda imagem tem exatamente uma das 5 categorias; SVG só existe para `logo`/`simbolo`.
6. Sem logo confiável: nenhum SVG e o lead segue com as outras três categorias.
7. Nenhuma imagem `pessoas` aparece na prévia gerada (inspeção do HTML de teste).
8. Custo de LLM por lead aparece no log e respeita o teto de R$ 2,00 (D21).
9. Cada cenário de `docs/score.md` reproduz exatamente o score esperado no teste unitário.
10. Lead com site ativo sai como `DESCARTADO` sem nenhuma chamada externa além da classificação.

## Notas

- O rastro já devolve `site`, `nota`, `avaliacoes` e `placeId`; não recoletar o que ele entregou.
- Instagram quebra primeiro (login, rate limit, DOM). Degrade para Places sem travar a fila.
- Sonda SMTP: timeout curto e resultado `valido`/`invalido`/`indeterminado`; indeterminado não bloqueia para sempre.
