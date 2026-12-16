# vektor

Motor de prospecção para negócios locais: coleta e qualifica leads, extrai e vetoriza a marca, gera uma prévia de site, aborda por e-mail → WhatsApp → Instagram e fecha no checkout.

Construído sobre o **Faro** (`joaovitormarquesdev/faro`) como core/painel, com um **sidecar** Node/TypeScript para o trabalho especializado. Deploy alvo: VPS Contabo (**Rocky Linux 10, 6 vCPU, 12 GB RAM, 200 GB NVMe**) + Cloudflare Edge.

## Comece por aqui

| Documento | Conteúdo |
| :--- | :--- |
| [`AGENTS.md`](./AGENTS.md) | Contexto operacional, regras rígidas e convenções para agentes |
| [`docs/faro.md`](./docs/faro.md) | **Contrato verificado** do Faro: API, modelos, restrições |
| [`planning.md`](./planning.md) | Arquitetura, fluxo e regras de negócio |
| [`roadmap.md`](./roadmap.md) | Estrutura do monorepo, 6 fases, deploy |
| [`docs/tasks/`](./docs/tasks/) | Specs executáveis por fase |
| [`docs/context.md`](./docs/context.md) | Vocabulário, estados do lead, invariantes |
| [`docs/score.md`](./docs/score.md) | Fórmula do score, tetos, bandas e casos de teste |
| [`docs/models.md`](./docs/models.md) | Modelos (Zen/Go/OpenRouter), preços, roteamento e fallback |
| [`docs/alerts.md`](./docs/alerts.md) | Alertas de LLM, severidade e circuit breaker |
| [`docs/decisions.md`](./docs/decisions.md) | Decisões fechadas e perguntas em aberto |
| [`docs/analysis.md`](./docs/analysis.md) | Análise crítica: o que o Faro já resolve, riscos e lacunas |
| [`docs/deploy.md`](./docs/deploy.md) | **Deploy na VPS**: hardening, `.env`, forks, up, TLS, backup |
| [`docs/runbook.md`](./docs/runbook.md) | Operação: parar, restaurar, RAM, WhatsApp, prévias |

## Deploy rápido (VPS)

```bash
git clone https://github.com/Sitos-Digital/Vektor.git /opt/vektor
cd /opt/vektor
# edite forks.env (forks vektor-faro/vektor-sellbird)
make setup          # cria .env, clona vendor/ e aplica patches
# edite .env (APP_URL, PAINEL_DOMINIO, ACME_EMAIL...)
make up
make health
```

Pré-requisitos, DNS/Cloudflare, Caddy, Beszel e backup no R2 estão em
[`docs/deploy.md`](./docs/deploy.md).

## Estrutura de deploy

```text
docker-compose.yml   # estende vendor/faro/docker-compose.yml
forks.env            # URLs e refs pinadas dos forks
patches/{faro,sellbird}/  # patches versionados, um diretório por fork
scripts/             # bootstrap, patches, backup R2, restore, cron, health
sidecar/             # workers, libs, mail e Dockerfile
skills/              # SKILL.md e contratos por nicho
deploy/Caddyfile     # TLS opcional do painel
vendor/              # clones gerados por `make setup` (não comitado)
```

## Status

Documentação concluída e alinhada ao código real do Faro (v0.4.0, commit
`33ecb43`) e do Sellbird. **44 decisões fechadas, nenhum bloqueio.** Piloto:
estética e beleza × Campo Mourão–PR, 120 leads/semana.

A infraestrutura da Fase 1 está montada (compose, forks vendorizados, patches,
backup/restore e runbook), e o sidecar agora tem workers, libs e motor de
e-mail próprios. **Ainda não houve homologação ponta a ponta em VPS real**:
faltam o primeiro `make up`, o schema no Postgres, SMTP/IMAP reais, APIs
externas, Playwright, teste de RAM e restore cronometrado.

Os patches de integração já estão prontos e testados: schema (`thompson_cells`,
`lead_media`, `outreach_touches`, `suppression_hashes`, `instagram_queue`,
`llm_calls`, `alert_state`, `sidecar_counters`), score/opt-out, advisory lock
do Chromium, Fila Instagram e, no Sellbird, eventos `email.sent`/`email.bounced`
+ `/healthz`. O código dos workers está em `sidecar/src/workers/`; o score tem
testes unitários e o build/typecheck passam.

> O sidecar cobre apenas o delta: Thompson sampling, enriquecimento com score, mídia/SVG, Agente de Site, Agente de Copy e cadência. Coleta, prévia no Cloudflare, tracking, WhatsApp, skills, checkout e monitoramento já existem no Faro.
