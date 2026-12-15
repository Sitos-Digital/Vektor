# Decisões e perguntas em aberto

Registro enxuto (ADR-lite). Uma decisão fechada entra em **Decidido** com o motivo; uma dúvida real entra em **Em aberto**. Ao mudar uma decisão, edite a linha e acrescente a data — não crie uma segunda versão.

## Resolvido (verificação dos repositórios e definições)

| Antes | Agora |
| :--- | :--- |
| Q1 — "Sellbird é self-hosted?" | **Sim**: `ethanplusai/sellbird`, AGPL-3.0, Python 3.11+, Docker Linux. Mas é dirigido por agente (Claude/Codex), dashboard em loopback e só 4 eventos de webhook. Ver Q11. |
| Q2 — "Qual o contrato de `/api/v1`?" | **Conhecido**: 14 áreas, OpenAPI em `/api/v1/openapi.json`, Bearer key. Resumo verificado em `docs/faro.md`. |
| Q5 — "Cloudflare Pages aguenta uma prévia por projeto?" | **Não é necessário**: o Faro publica todas as prévias em um único projeto (`faro-previas`), com caminho por lead. |
| Q8 — "Submodule ou fork?" | **Fork em repositório separado** (`vektor-faro`), com patches de integração versionados e `upstream` apontando para o original. |
| Q12 — "A AGPL impede usar?" | **Não para uso interno.** O sistema não é vendido nem oferecido como serviço a terceiros; as prévias publicadas não são o software. A obrigação do §13 só nasceria se alguém de fora interagisse com o painel pela rede. |
| Q4 — "Quais os pesos do score?" | **Definidos** em `docs/score.md`: site (50, com teto), contato (35), empresa (15), corte em 60, bônus MX +10. |
| Q3 — "Quem tira a prévia do ar?" | **Job no sidecar**: varre `expiraEm` vencido e chama `PATCH /previas/:id` com `publicar:false`. |
| Q6 — "Semáforo de Chromium?" | **Advisory lock no Postgres** (`pg_try_advisory_lock`), com timeout e liberação automática na queda do processo. |
| Q7 — "LGPD?" | **Interesse legítimo + opt-out**: aviso de origem no primeiro contato, opt-out em 1 clique, retenção de 90 dias após o último toque. |
| Q9 — "Custo de LLM por lead?" | **Teto de R$ 2,00**, medido por `llm_calls`; estourou, a geração para e registra. |
| Q10 — "Apollo?" | **Apollo grátis condicional**: 75 créditos/mês, só `score ≥ 60` (ou ≥ 55 sem site) e sem e-mail, com contador próprio. Ver D39. |
| Q11 — "Quem envia os e-mails?" | **SMTP/IMAP próprio** no sidecar — confirma D14. |
| Q13 — "Modelo por nicho ou por lead?" | **Por nicho**: um modelo aprovado por contrato, variação por `valores` e SVG. |
| LLM — "Qual fornecedor?" | **OpenRouter em produção (primário), Zen como fallback, Go só em desenvolvimento** (revisado em 15/12/2026). Roteamento e preços em `docs/models.md`. |

## Decidido

| ID | Decisão | Motivo | Consequência |
| :--- | :--- | :--- | :--- |
| D1 | PostgreSQL 16 é o banco único, compartilhado entre Faro e sidecar | SQLite gera `SQLITE_BUSY` sob escrita concorrente dos dois processos | `DATABASE_URL` com `@prisma/adapter-pg`; toda entidade nova nasce no Postgres |
| D2 | Sidecar é processo separado do Faro (Node/TS) | Isola CPU/RAM e permite deploy independente | Comunicação só por `/api/v1` com Bearer key; nunca lê `dados/` |
| D3 | Fila no próprio Postgres (`FOR UPDATE SKIP LOCKED`), sem Redis no início | Menos um serviço em 4 vCPU | Workers idempotentes; Redis só com decisão nova |
| D4 | Um único Chromium na VPS, com semáforo global entre rastro e sidecar | 6 vCPU / 12 GB de referência não sustentam renderizações paralelas com o sidecar | Toda chamada Playwright adquire o lock |
| D5 | Prévia sempre `noindex` e com expiração em 30 dias | Já é o comportamento do Faro (`Previa.expiraEm`), reutilizado | Job do sidecar chama `PATCH /previas/:id` com `publicar:false` ao vencer |
| D6 | Instagram é sempre assistido por humano | Automatizar DM viola os termos da plataforma | Fila no painel com copy, print e botão "marcar como enviado" |
| D7 | Hard-stop em site próprio ativo | O produto vende site para quem não tem | Usar `temSiteProprio()` + `semSite` do rastro antes de gastar Apollo/SMTP/LLM |
| D8 | Skills (`SKILL.md`) versionadas no repo e sincronizadas por `POST /api/v1/skills` | Prompt precisa de diff, revisão e rollback; o POST do Faro já faz upsert por `slug` | Repo é fonte de verdade; o painel é espelho |
| D9 | Fallback tipográfico/monograma quando não há logo ou símbolo confiável | A maioria dos leads locais não tem marca vetorizável | Layout nunca depende de logo |
| D10 | WhatsApp via Baileys com travas do Faro (teste, limite diário, intervalo, lista negra) | Baileys é API não oficial; o Faro já implementa as travas | Número dedicado; sidecar só enfileira, não fura a trava |
| D11 | **Faro é a base; o sidecar implementa só o delta** | Coleta, prévia, Cloudflare, tracking, WhatsApp, skills, checkout e monitoramento já existem e são testados | Nenhum worker reimplementa capacidade do Faro; ver a tabela em `docs/faro.md` |
| D12 | **Prévia nasce de `Modelo` + `valores`**, nunca de HTML solto | `POST /previas` exige `modeloId`; o HTML é renderizado com `{{marcações}}` | O Agente de Site produz um `Modelo` (por nicho ou por lead) e o mapa de valores |
| D13 | **As 6 etapas do Faro são fixas**; estado fino vive no sidecar | `etapa` é string validada por `ehEtapa()` em todo o painel e na API | Adicionar apenas `subestado` (nullable) ao `Negocio` para fila IG e cadência, em vez de novas etapas |
| D14 | **v1 usa motor de e-mail próprio (SMTP + IMAP)** no sidecar; Sellbird fica fora do caminho crítico | Sellbird exige assinatura Claude/Codex, roda dashboard em loopback e não expõe `sent/opened/bounced` | Menos custo fixo e controle total do toque; confirmado em Q11 |
| D15 | **Ferramenta interna**: o produto vendido é o site, não o sistema | Uso próprio; nada de distribuir, revender ou operar para terceiros | Sem multi-tenant, sem cadastro de clientes no painel, sem página de planos; patches do Faro ficam versionados no fork e continuam AGPL |
| D16 | **Score em camadas com teto por status de site** (50/35/15, corte 60) | A ordem declarada é sem site → contato → empresa; peso puro deixaria contato compensar site ruim | `score`, `scoreVersao` e `scoreDetalhe` no `Negocio`; fórmula em `docs/score.md` |
| D17 | **Faro é fork em repositório separado** (`vektor-faro`), não submodule | Patches de integração ficam no histórico e a atualização do upstream é controlável | `upstream` configurado, commit pinado, patches documentados; vektor referencia o fork |
| D18 | **Expiração de prévia por job no sidecar** | É o ponto que já tem fila, log e retry; não exige cron novo no Faro | Worker diário chama `PATCH /previas/:id` com `publicar:false`; idempotente |
| D19 | **Advisory lock do Postgres** para o Chromium | Sem serviço novo e sem lock órfão se o processo morrer | `pg_try_advisory_lock` + timeout; mesma chave para rastro e sidecar |
| D20 | **Modelo de site por nicho** | Um modelo aprovado serve dezenas de leads; custo e qualidade previsíveis | `Modelo` por contrato; variação por `valores` (cor, texto, seções) e SVG |
| D21 | **Teto de R$ 2,00 de LLM por lead** | Margem previsível; custo medido em `llm_calls` | Acumulado por lead; ao estourar, aborta geração/auditoria e registra motivo |
| D22 | **Apollo grátis condicional** | Preserva a cota de 75 créditos/mês | Contador mensal; só `score ≥ 60` sem e-mail; sem e-mail após Apollo, segue por telefone |
| D23 | **LGPD por interesse legítimo com opt-out** | Contato B2B com base legal, aviso e saída fácil | Aviso de origem no D0, opt-out em 1 clique, retenção de 90 dias após o último toque; hash de opt-out permanente |
| D24 | **LLM: OpenRouter primário, Zen como fallback, Go só em desenvolvimento** (revisado em 15/12/2026) | Zen estava sem saldo; OpenRouter assume a produção com o mesmo cliente OpenAI-compatible | Roteamento fixo em `docs/models.md`; IDs em `models.ts`; custo por chamada alimenta o teto de R$ 2,00 |
| D25 | **Circuit breaker por provedor + alertas de LLM (A1–A14)** | Provedor de LLM cai sem derrubar container: o Beszel fica verde e o funil para | Regras em `docs/alerts.md`; `401/403` para tudo na hora; `llm_calls` e `alert_state` no Postgres |
| D26 | **Site pago fica no Cloudflare Pages**, com domínio próprio do cliente ou `nome-empresa.sitos.digital` | CDN e TLS resolvidos; mesma infraestrutura da prévia | **Prévia** segue no projeto único `faro-previas`; **site pago** ganha projeto Pages próprio (criado pela API) + domínio do cliente, porque domínio customizado aponta para a raiz do projeto |
| D27 | **Cobrança única: R$ 600 (BR) e US$ 350 (EUA)** | Sem recorrência; decisão comercial do operador | Hospedagem e suporte ficam por conta própria para sempre → limitar clientes por VPS e medir custo por site |
| D28 | **Piloto a 120 leads/semana (~17/dia); 300/semana é o teto após a rampa** | 3 caixas, célula finita e teto de LLM só fecham em 120/semana | 3 caixas a 17–24 envios/dia; 4ª caixa quando o volume sustentado passar de 250/semana |
| D29 | **Piloto: estética e beleza × Campo Mourão–PR (raio de 50 km)** | Cidade média com pouca presença web no nicho; raio cobre os municípios vizinhos | A célula é finita: ~250–350 estabelecimentos na cidade, menos após score. Expandir para Maringá/Cianorte antes de sustentar 300/semana |
| D30 | **Caixas de e-mail na Hostinger, em domínio separado** | Custo baixo e IMAP/SMTP acessíveis | Domínio de envio ≠ `sitos.digital`; SPF/DKIM/DMARC e limite do plano a verificar |
| D31 | **Aprovação humana nas 20 primeiras prévias** | Valida contrato de nicho e layout com risco baixo | Faro usa status `ENVIADA`/`APROVADA`; depois disso, auditoria visual passa a liberar sozinha |
| D32 | **Teto mensal de LLM: R$ 150** | Guarda-corpo de custo | No piloto (120/semana) o gasto fica em R$ 52–77/mês; o teto só aperta quando o volume subir para 300/semana → revisar antes |
| D33 | **Fila Instagram nativa no Faro** | Operador já vive no painel | Aba nova no fork, em vez de segunda tela |
| D34 | **Nenhuma foto de pessoa vai para prévia ou site** | Direito de imagem: usar rosto de dono/cliente sem autorização é passivo jurídico | `lead_media` guarda `pessoas` para contexto, mas o Agente de Site só publica `logo`, `simbolo`, `local` e `produto_ou_servico` |
| D35 | **IA do Faro em modo rascunho** para leads do vektor | Evita duas vozes automáticas na mesma conversa | Resposta só sai com aprovação humana; nada de envio automático |
| D36 | **Resposta em até 4 h úteis**, com rascunho de IA e aprovação sua | Velocidade de resposta é o que mais converte; rascunho reduz o custo do tempo | Cadência pausa ao responder e espera a aprovação; alerta A14 se passar de 4 h |
| D37 | **Patch no `servicos/rastro`** para usar a mesma chave de advisory lock | O lock do sidecar não alcança outro processo; sem isso a RAM estoura | Patch pequeno no fork, adquirindo o lock antes de abrir o Chromium |
| D38 | **Conta de Instagram dedicada** para a prospecção | Separa vida pessoal, reduz risco de bloqueio e dá identidade ao DM | Perfil próprio, com bio coerente com a oferta |
| D39 | **Apollo também a partir de score 55 quando o lead não tem site** | Sem isso, lead só-telefone com 55–59 fica sem e-mail e sem canal para sempre | Contador de 75 créditos prioriza `sem site`; sem e-mail após Apollo, segue por telefone/WhatsApp |
| D40 | **Opt-out em rota pública do Faro (`/o/:token`)**, não no sidecar | O Faro já serve rotas públicas; expor HTTP no sidecar aumenta superfície de ataque | Token assinado, um clique, grava `suppression_hashes` e move para `DESCARTADO` |
| D41 | **Sem rastreamento de abertura de e-mail** | Pixel de abertura prejudica entrega e mente (bloqueio de imagens) | `outreach_touches` guarda `enviado`, `respondeu`, `bounce_hard`, `bounce_soft`, `optout`; clique vem do `EventoPrevia` do Faro |
| D42 | **Sellbird fica em fork separado (`vektor-sellbird`), fora do compose da v1** | D14 mantém o motor SMTP/IMAP próprio no sidecar; o Sellbird exige assinatura de agente e dashboard em loopback | `forks.env` e `patches/sellbird/` existem, mas `CLONE_SELLBIRD=0` e nenhum serviço no compose; patches ficam prontos para quando/se entrar |
| D43 | **Forks vendorizados em `vendor/` com refs pinadas em `forks.env` + patches em `patches/<fork>/`** | D17 veta submodule; vendor descartável torna o patch auditável e o deploy reproduzível | `make setup` clona no ref pinado e aplica patches; `make update-forks` recria; edição vale no fork, nunca em `vendor/` |
| D44 | **O compose raiz estende `vendor/faro/docker-compose.yml` e o `.env` raiz é a fonte dos segredos de infraestrutura** | Evita duplicar os quatro serviços do Faro; chaves de provedor continuam cifradas no banco pelo painel | Requer Compose ≥ 2.24 (`!override`); `scripts/write-faro-env.sh` gera um `vendor/faro/.env` mínimo (sem R2/AWS/Telegram); mudança de serviço/volume atualiza `docs/deploy.md` |

## Em aberto

Nenhuma decisão bloqueante. O piloto está definido em `estetica × campo-mourao-pr` (D29).

Verificações pendentes (não são escolhas, são cotas a confirmar):

- Cloudflare Pages: deployments/mês para prévias e domínios por projeto para sites pagos.
- Hostinger: envios/dia por caixa, IMAP e requisitos de SPF/DKIM/DMARC do plano.
- Zen: se existe endpoint público de saldo para o alerta A2.

Decisões adiadas de propósito:

- Operação em inglês (US$ 350): copy, contrato e fuso — só quando houver lead nos EUA.
- 4ª caixa de e-mail: ao passar de 250 leads/semana sustentados.
- Expansão de célula: Maringá, Cianorte e cidades do raio de 50 km, quando Campo Mourão esgotar.
- Revisão do teto mensal de LLM (R$ 150 → R$ 250) depois do piloto.
