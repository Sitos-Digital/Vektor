# Patches do Faro (`vektor-faro`)

Upstream: `joaovitormarquesdev/faro` — AGPL-3.0.
Base pinada: **v0.4.0**, commit `33ecb436adae87399bf8a8e969bebbb0a4402af9`
(ver [`docs/faro.md`](../../docs/faro.md)).

Todos os patches abaixo foram aplicados e testados sobre o commit pinado
(`make setup` → `apply-patches.sh`), na ordem do nome.

| Patch | Decisão | O que muda |
| :--- | :--- | :--- |
| `0001-dockerignore.patch` | deploy | Adiciona `.dockerignore` ao Faro: sem isso o `COPY . .` manda `.env`, `.git`, `dados/` e `node_modules` para a imagem. |
| `0002-schema-vektor.patch` | D13/D21/D33/D40 | `Negocio.email`, `subestado` e `score/scoreVersao/scoreDetalhe`; tabelas `thompson_cells`, `lead_media`, `outreach_touches`, `suppression_hashes`, `instagram_queue`, `llm_calls`, `alert_state` e `sidecar_counters`; `POST/PATCH /negocios` aceita e-mail, subestado e score. |
| `0003-rastro-advisory-lock.patch` | D19/D37 | `servicos/rastro` usa `pg_try_advisory_lock` na mesma chave do sidecar; mantém o lock enquanto o Chromium está aberto e fecha o browser após `RASTRO_IDLE_CLOSE_MS` (padrão 60 s) ocioso para liberar a vez. O tempo de espera é `RASTRO_LOCK_TIMEOUT_MS` (padrão 15 min). |
| `0004-optout-publico.patch` | D23/D40 | Rota pública `/o/:token` (HMAC com `APP_SECRET`), grava hashes SHA-256 de e-mail/telefone/domínio e move o negócio para `DESCARTADO`. |
| `0005-fila-instagram.patch` | D6/D33 | Aba **Fila Instagram**, API `/api/v1/fila-instagram` (listar, enfileirar, marcar enviado) e ação do painel. |
| `0006-dockerfile-build-postgres.patch` | deploy | Build do Next gera o Prisma client para o provedor do `ARG` e não exige banco acessível no build. |
| `0007-lead-reviews.patch` | D34/prova social | Tabela `lead_reviews` para avaliações reais coletadas do Google Maps. |
| `0008-rastro-perto-cidade.patch` | extração | Com `perto` (lat/lng/raio), a busca do Maps inclui a cidade no texto (`<termo> em <cidade>`) e mantém o filtro de raio. Sem isso, o Maps devolve a vitrine regional inteira (ex.: Toledo/Cascavel a ~150 km de Campo Mourão) e todos os seeds caem fora dos 50 km (`0 aceitos`). |
| `0009-previa-local-sem-cloudflare.patch` | homologação local | Sem Cloudflare Pages configurado, `publicarPrevia` publica a prévia no próprio Faro (`/p/:slug`), grava `linkPublico`/`publicadaEm` e mantém `noindex`/expiração; com Cloudflare configurado, o comportamento não muda. |
| `0010-lead-identidade-visual.patch` | identidade visual | Adiciona `lead_media.identidade` (JSON) para guardar cores, formas e tipografia extraídas de logo/símbolo antes da geração do site. |

## Detalhes que o sidecar precisa replicar

- **Token de opt-out**: `HMAC-SHA256(APP_SECRET, "optout:" + negocioId)` em
  base64url, 32 caracteres, formato `<negocioId>.<assinatura>`. Implementação
  espelhada em `sidecar/src/lib/optout.ts`.
- **Hash de supressão**: SHA-256 de e-mail (trim/minúsculas), telefone (dígitos
  com DDI) e domínio (host sem `www`). Espelhado em
  `sidecar/src/lib/supressao.ts`.
- **Lock do Chromium**: chave `0x56454b54` (`1447381844`), a mesma em
  `servicos/rastro/src/chromium-lock.ts` e `sidecar/src/lib/chromium-lock.ts`.
- **Fila Instagram**: o sidecar cria itens por `POST /api/v1/fila-instagram` e
  o humano confirma no painel; o sidecar pode consultar por `GET`.

## Próximos patches (não incluídos)

- Workers e skills não precisam de patch no Faro; vivem no sidecar.
- Se o upstream mudar, atualize o patch no fork, não use `git apply --reject`.
