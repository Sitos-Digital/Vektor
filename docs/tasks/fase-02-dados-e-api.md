# Fase 2 — Dados do funil e Fila Instagram no Faro

**Objetivo:** o Postgres tem o que falta para o funil, a Fila Instagram existe no painel e a prévia expira de verdade — sem criar endpoints que o Faro já tem.

**Depende de:** Fase 1; Q3 decidida (job no sidecar).

## Entregáveis

- [ ] Migração Prisma (no fork) adicionando, com índices:
  - `thompson_cells` — `nicho`, `regiao`, `alpha` (1), `beta` (1), `quarentena_ate`, `ultima_coleta`; único (`nicho`,`regiao`).
  - `lead_media` — `negocio_id`, `origem` (`places`/`instagram`), `categoria` (5 valores), `url_original`, `svg_otimizado`, `aprovado`; índice (`negocio_id`,`categoria`).
  - `outreach_touches` — `negocio_id`, `canal`, `tentativa_tipo` (`D0`/`F1`/`F2`/`MANUAL`), `enviado_em`, `dia_semana_envio`, `hora_envio`, `respondeu_em`, `dia_semana_resposta`, `hora_resposta`, `status`; índice (`negocio_id`,`canal`,`enviado_em`).
  - `suppression_hashes` — `hash_sha256` único, `motivo`, `criado_em`.
  - `Negocio.subestado` — `String?` (ver D13 e `docs/context.md`).
  - `Negocio.score` (`Int?`), `scoreVersao` (`String?`), `scoreDetalhe` (`String?`, JSON) — ver `docs/score.md`.
  - `llm_calls` — `lead_id`, `tarefa`, `provedor`, `modelo`, `tokens_in`, `tokens_out`, `custo_usd`, `latencia_ms`, `status`, `fallback_de`, `criado_em`; índice (`criado_em`), (`lead_id`).
  - `alert_state` — `chave` único, `aberto_desde`, `ultimo_envio`, `mensagem_id` (dedup dos alertas).
- [ ] Aba **Fila Instagram** no painel: filtra `etapa=CONTATADO` + `subestado=fila_instagram`, mostra perfil IG, copy gerada, print da prévia, link e botão "marcar como enviado" (grava `outreach_touches` com `canal=instagram`, `tentativa_tipo=MANUAL`).
- [ ] Job de expiração **no sidecar**: para cada `Previa` com `expiraEm` no passado, chama `PATCH /api/v1/previas/:id` com `{ "publicar": false }` e move o negócio para `DESCARTADO` com `motivoDescarte`. Nunca altera `RESPONDEU` ou `FECHADO` — nesses casos, só remove a prévia.
- [ ] Prazo de aprovação: prévia manual não aprovada em **7 dias** expira e o lead volta para `reavaliar` (evita pilha de prévias paradas).
- [ ] Rota pública de opt-out no Faro (`/o/:token`, token assinado) que grava `suppression_hashes` e move o negócio para `DESCARTADO` (D40).
- [ ] `docs/api-faro.md` gerado a partir de `GET /api/v1/openapi.json`, com os campos que o sidecar usa e exemplos.
- [ ] Sincronização de skills pelo endpoint existente (`POST /api/v1/skills`, upsert por `slug`).

## Fora de escopo

Scoring, chamadas externas de enriquecimento, geração de site, envio de e-mail.

## Critério de pronto

1. `npm run db` aplica tudo em Postgres vazio e o painel continua abrindo sem erro de tipo.
2. `docs/api-faro.md` bate com o OpenAPI servido; toda rota citada responde como documentado.
3. `etapa` aceita apenas os 6 valores; tentar outro retorna erro de validação.
4. Um negócio com `subestado=fila_instagram` aparece na Fila Instagram, permite copiar copy, baixar print e registrar envio.
5. Publicar uma prévia, forçar `expiraEm` no passado e rodar o job: a URL do Cloudflare deixa de responder e o negócio vira `DESCARTADO`.
6. Skill alterada no repo chega ao Faro após restart do sidecar, sem duplicar `slug`.
7. Prévia manual não aprovada em 7 dias volta para `reavaliar` e expira sem envio.
8. Prévia de negócio `FECHADO` expira sem mudar a etapa; o site pago continua no projeto dele.

## Notas

- Não crie endpoint `/previews` nem `/negocios/:id/etapa` novo: `PATCH /api/v1/previas/:id` (`publicar`) e `POST /api/v1/negocios/:id/etapa` já existem.
- O Cloudflare usa um projeto único (`faro-previas`); nada de projeto por lead.
