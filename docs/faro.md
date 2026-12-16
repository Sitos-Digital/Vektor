# Faro — base verificada

Fatos conferidos no código do repositório `joaovitormarquesdev/faro` (commit `33ecb43`, versão 0.4.0), não no README. Serve para o sidecar ser escrito contra o que existe de verdade.

## Identidade e licença

| Item | Valor |
| :--- | :--- |
| Repositório | `https://github.com/joaovitormarquesdev/faro` |
| Base | Fork do Garimpo (Matheus Mongarde) |
| Licença | **AGPL-3.0** no conjunto; partes herdadas em MIT |
| Stack | Next.js 16.4, React 19.2, TypeScript, Tailwind 4, Prisma 7.10 |
| Node | ≥ 20.19 |
| Banco | SQLite (`file:./dados/faro.db`) ou Postgres via `DATABASE_URL` + `@prisma/adapter-pg` |
| Porta | 3000 |

**AGPL importa.** Se o Faro for modificado e oferecido como serviço pela rede, as modificações precisam ser publicadas em AGPL. O sidecar é processo separado e fala por HTTP, mas a fronteira jurídica deve ser confirmada antes de vender o conjunto como produto fechado.

## Serviços (docker-compose do próprio repo)

| Serviço | Porta | Papel |
| :--- | :--- | :--- |
| `sistema` | 3000 | Painel + API `/api/v1` |
| `rastro` | 4310 | Playwright/Chromium lendo o Google Maps + Places + Serper + OpenStreetMap |
| `whatsapp` | 4320 | Baileys (QR) |
| `voz` | 4330 | STT/TTS |

Em produção o repo usa PM2 (`ecosystem.config.cjs`) com `GOOGLE_MAPS_HEADLESS=1` na VPS; Docker também é suportado (Linux). Rastro tem `RASTRO_LIMITE_HORA`.

## API `/api/v1`

Autenticação: `Authorization: Bearer <chave>` (chaves criadas no painel). O mapa completo está em `GET /api/v1` e o OpenAPI em `GET /api/v1/openapi.json` — **gerar `docs/api-faro.md` a partir dele, não daqui**.

Rotas que o sidecar usa:

| Rota | Uso |
| :--- | :--- |
| `GET/POST /api/v1/negocios` | Listar/criar lead (sem duplicar). Campos: `nome`, `whatsapp`, `telefone`, `cidade`, `categoria`, `endereco`, `site`, `instagram`, `nota`, `avaliacoes`, `linkMaps`, `placeId`, `foto`, `observacoes` |
| `PATCH /api/v1/negocios/:id`, `POST /negocios/:id/etapa` | Editar e mover de etapa |
| `POST /api/v1/rastro` | Coleta. `{ tipo \| nome, cidade \| perto:{lat,lng,raioKm}, limite ≤20 (40 em raio), semSite, adicionar, fontes }` |
| `POST /api/v1/modelos` | Cria template: `{ nome, html (até 2 MB), trocas[] }` |
| `POST /api/v1/previas` | Gera prévia: `{ negocioId, modeloId, valores }` → `{ previa, link }` |
| `GET /api/v1/previas?negocioId=`, `PATCH /api/v1/previas/:id` | `{ status: RASCUNHO\|ENVIADA\|APROVADA\|DESCARTADA, publicar: bool }` |
| `GET/POST /api/v1/skills` | Lista; grava com `origem: "api"` (POST cria **ou atualiza** pelo `slug`) |
| `GET /api/v1/skills?conteudo=1` | Skill com corpo e referências |
| `POST /api/v1/skills/importar` | Importa de repositório GitHub |
| `GET /api/v1/lista-negra`, `POST /lista-negra/checar` | Lista negra e verificação de texto |
| `GET/PATCH /api/v1/conversas/travas`, `POST /conversas/enviar`, `GET /conversas/novas` | WhatsApp com travas |
| `POST /api/v1/cobrancas` | Link de pagamento (Mercado Pago, Stripe, Asaas, Pix) |
| `GET /api/v1/custos`, `GET /api/v1/clientes`, `GET/POST /api/v1/cobrancas` | Custo e pós-venda |
| `POST /api/v1/sites/checar`, `PATCH/DELETE /api/v1/sites/:id` | Monitoramento dos sites (não há `GET /api/v1/sites`; a lista fica no painel `/sites`) |
| `GET/POST /api/v1/fila-instagram`, `PATCH /fila-instagram/:id` | Fila assistida do Instagram (fork, D33) |
| `GET /o/:token` | Opt-out público (fork, D40; sem Bearer) |

## Modelo de dados (Prisma, `prisma/schema.base.prisma`)

- `Negocio` — `etapa` é string com **6 valores fixos**: `ENCONTRADO`, `PREVIA_PRONTA`, `CONTATADO`, `RESPONDEU`, `FECHADO`, `DESCARTADO`. Também `origem` (`rastro`, `manual`, `api`, `importacao`), `valorFechado` em centavos, `semWhatsapp`, `conversaPausada`. O fork acrescenta `email`, `subestado`, `score`, `scoreVersao` e `scoreDetalhe`.
- `Previa` — `slug` único, `modeloId`, `negocioId`, `valores` (JSON string), `status`, `expiraEm` (padrão 30 dias), `linkPublico`, `publicadaEm`.
- `EventoPrevia` — `ABRIU`, `CLIQUE` (x, y, largura, alvo, href), `ROLAGEM` (valor = %), `SAIU` (segundos), com `sessao`, `aparelho`, `origem`.
- `Modelo` — `html` com marcações `{{variavel}}` + `trocas` (texto original → variável).
- `Skill` — `slug` único, `nome`, `descricao`, `conteudo`, `referencias` (JSON), `origem`.
- `Evento` — trilha por negócio (`BUSCA`, `NEGOCIO_CRIADO`, `PREVIA_GERADA`, `MENSAGEM_ENVIADA`, `RESPOSTA_RECEBIDA`, `ETAPA_MUDOU`, `PAGAMENTO`…).
- `Cliente`, `Site`, `SiteChecagem`, `SiteIncidente` — pós-venda e **monitoramento de uptime embutido**.
- `Cobranca`, `Gasto`, `ItemListaNegra`, `ChaveApi`, `Busca`, `Achado`.

No upstream não existem `thompson_cells`, `lead_media`, `outreach_touches`,
`suppression_hashes`, `instagram_queue`, `llm_calls`, `alert_state`,
`sidecar_counters` nem `Negocio.email/subestado/score`. O fork `vektor-faro`
já traz tudo isso em `patches/faro/0002-schema-vektor.patch`.

O fork também implementa (patches `0004`/`0005`):

- rota pública `/o/:token` para opt-out (D40);
- aba **Fila Instagram** e API `/api/v1/fila-instagram` (D33);
- `POST/PATCH /api/v1/negocios` aceitando `email` e `subestado`.

## O que o Faro já resolve (e o plano estava reimplementando)

| Capacidade | Onde já existe |
| :--- | :--- |
| Coleta no Maps com 4 fontes e dedupe por `placeId` | `POST /rastro`, `servicos/rastro` |
| Filtro de quem não tem site | `semSite` no rastro + `temSiteProprio()` |
| Prévia publicada no Cloudflare com **um único projeto** (`faro-previas`) | `src/lib/cloudflare-pages.ts` |
| Expiração de prévia em 30 dias | `Previa.expiraEm` + render recusa expirada |
| Tracking de visita, clique (mapa de calor), rolagem e tempo | `EventoPrevia` |
| WhatsApp com travas: modo teste, limite diário, intervalo, lista negra | `conversas/travas`, `conversas/enviar` |
| Skills versionadas com sync e importação | `/skills`, `/skills/importar` |
| Checkout Mercado Pago/Stripe/Asaas/Pix | `/cobrancas` |
| Monitoramento dos sites dos clientes | `Site`, `SiteChecagem`, `MONITOR_TOKEN` |
| Custo de tokens por modelo/função | `Gasto`, `/custos` |

## Restrições que o sidecar precisa respeitar

1. **Prévia nasce de `Modelo` + `valores`**, não de HTML avulso. O Agente de Site deve produzir (a) um `Modelo` com `{{marcações}}` e (b) o mapa de `valores` — ou um modelo por nicho reutilizado entre leads.
2. **Etapas são 6 e fixas.** Estados intermediários do funil (fila IG, WhatsApp pendente, bounce) vivem em tabelas do sidecar, não em novas etapas — a menos que se decida migrar o Faro.
3. **Skills entram por POST** com `slug`; não há `PUT` separado.
4. **Cloudflare é um projeto só para prévias**, com caminho por lead. Site pago usa projeto próprio por cliente (domínio customizado aponta para a raiz).
5. **Uma instância de Chromium** já é caríssima no rastro; o sidecar precisa do mesmo semáforo.
6. **Faro tem AGENTS.md próprio** avisando que o Next.js 16 diverge do treinamento. Ler `node_modules/next/dist/docs/` antes de codar no painel.
7. `dados/` e `.env` são segredo (sessão de WhatsApp, chaves cifradas em AES-256).
