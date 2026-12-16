# vektor — contexto para agentes

Motor de prospecção: encontra negócios locais sem site, gera uma prévia do site, aborda por e-mail → WhatsApp → Instagram e fecha no checkout. O **Faro** (`joaovitormarquesdev/faro`) é o core/painel; o **sidecar** em Node/TypeScript é onde vive o trabalho especializado (coleta, enriquecimento, mídia, geração, cadência).

## Estado atual (leia antes de assumir qualquer coisa)

- Documentação + **esqueleto de deploy** da Fase 1: `docker-compose.yml`, `Makefile`, `scripts/`, `deploy/Caddyfile`, `forks.env`, `patches/` e `sidecar/` (Node/TS strict com `/health`).
- **Patches prontos** em `patches/faro/`: schema estendido, advisory lock do rastro, opt-out público e Fila Instagram; em `patches/sellbird/`: eventos `email.sent`/`email.bounced` e `/healthz`. Todos aplicáveis no commit pinado por `make setup`.
- O **sidecar já tem** `workers/` (expansion, enrichment, media-svg, site-builder, cadence, maintenance), `lib/` (Faro, LLM, score, fila, lock, copy, auditoria) e `mail/smtp-imap.ts`. Ainda **não houve homologação ponta a ponta** com APIs reais, SMTP/IMAP, Playwright e Postgres; trate o código como implementação inicial, não como fase concluída.
- `skills/` contém `ui-craft` e `lp-aida-high-conversion` (geração do site, incluindo `references/ux-checklist.md`) e `vektor-copy-multicanal` (cadência); o site-builder e a cadência as leem do repo.
- `vendor/` é gerado por `make setup` e **não é comitado**. O compose estende `vendor/faro/docker-compose.yml`; não reescreva os serviços do Faro no compose raiz.
- O **Faro já existe e é público** (`joaovitormarquesdev/faro`, v0.4.0, commit `33ecb43`, AGPL-3.0). O contrato real foi verificado e está em `docs/faro.md` — use-o em vez de supor endpoints.
- O **Sellbird também existe** (`ethanplusai/sellbird`, AGPL-3.0, Python). Fica em fork separado (`vektor-sellbird`) e **fora do compose da v1** (D14/D42); ver `docs/analysis.md`.
- VPS de referência: **Rocky Linux 10, 6 vCPU, 12 GB RAM, 200 GB NVMe, swap 4 GB**. A infraestrutura ainda **não foi homologada em VPS real** (primeiro `make up`, schema no Postgres, RAM e restore cronometrado). Não marque a Fase 1 como concluída sem esses testes.

## Regra de ouro: reutilize o Faro

O sidecar cobre apenas o **delta**: Thompson sampling, enriquecimento com score, Apollo, sonda SMTP, pipeline de mídia/SVG, Agente de Site, Agente de Copy e a cadência multitoque. Coleta no Maps, prévia no Cloudflare, expiração, tracking, WhatsApp com travas, skills, checkout e monitoramento de sites **já existem no Faro** e devem ser chamados por API — não reimplementados.

## Topologia (quem é dono de quê)

| Componente | Dono de |
| :--- | :--- |
| **Faro** (Next.js 16 + Prisma) | CRM/esteira, API `/api/v1`, catálogo de skills, Baileys, previews no Cloudflare Pages, checkout Mercado Pago, Fila Instagram (a criar, D33) e rota de opt-out (a criar, D40) |
| **PostgreSQL 16** | Fonte única de verdade: leads, células Thompson, `lead_media`, `outreach_touches`, supressão |
| **Sidecar** (Node/TS) | Todos os workers assíncronos, chamadas a OpenSERP/Apollo/LLM, Playwright, escalada de canal |
| **Motor de e-mail** (sidecar) | SMTP de envio + IMAP de resposta/bounce: 3 caixas, sticky sender, teto diário, opt-out |
| **Beszel + Uptime Kuma (opcional)** | Telemetria da VPS e disponibilidade de serviços internos; sites de clientes ficam no `Site` do Faro |

Regra de fronteira: lógica de negócio pesada e agendada mora no **sidecar**; o Faro expõe API e tela. Persistência é sempre **Postgres**, nunca SQLite.

## Regras rígidas

1. **Um Chromium por VPS.** Toda renderização Playwright (sidecar e o rastro do Faro) passa pelo mesmo semáforo global.
2. **RAM é o orçamento mais apertado.** Teste de concorrência (Rastro + auditoria Playwright) precisa manter a VPS abaixo de 3,5 GB; em repouso, abaixo de 1,8 GB.
3. **Hard-stop em site ativo.** Negócio com website próprio funcional é descartado, sem exceção.
4. **Score ≥ 60 para avançar.** Abaixo disso: `reavaliar` (45–59) ou descarte (<45), nunca prévia.
5. **Apollo só quando falta e-mail** e o lead passou do corte (60, ou 55 quando não tem site), para preservar a cota gratuita.
6. **Nada inventado no site do lead**: sem depoimentos, prêmios, número de registro ou especialidade que não venha do contrato de nicho ou de fonte coletada.
7. **Prévia sempre `noindex` e com expiração em 30 dias.**
8. **Supressão antes de qualquer toque**: consulte `suppression_hashes`; opt-out é terminal.
9. **Instagram é fila assistida.** Um humano confirma o envio; nada de DM automatizado.
10. **Secrets só em `.env`** (fora do git). Domínio próprio, chaves e tokens nunca no código.
11. **Ferramenta interna.** O que se vende é o site do cliente, não o sistema: sem multi-tenant, sem cadastro de clientes no painel, sem planos. Faro e Sellbird são AGPL — patches ficam no fork, sem relicenciamento, e o painel não é aberto a terceiros.
12. **Custo de LLM ≤ R$ 2,00 por lead.** Ao estourar, a geração para e o motivo é registrado — nunca "só mais uma tentativa".
13. **Nenhuma foto de pessoa** (rosto de dono, cliente ou equipe) em prévia ou site, mesmo que exista em `lead_media`.

## Convenções

Provisórias, mas mantenha-as consistentes até que uma decisão registre outra coisa:

- TypeScript `strict`; dinheiro e datas em UTC; identificadores de código em inglês, textos de produto em pt-BR.
- Workers **idempotentes** e seguros para reexecução: fila via `FOR UPDATE SKIP LOCKED`, sem estado em memória.
- Um worker por arquivo em `sidecar/src/workers/`, um webhook por arquivo em `sidecar/src/webhooks/`.
- Chamadas ao Faro passam por `sidecar/src/lib/faro-client.ts` (tipado). Nenhum `fetch` solto para `/api/v1`.
- Chamadas de LLM passam por `sidecar/src/lib/llm.ts`; IDs de modelo só em `models.ts` (`docs/models.md`). Zen em produção, Go só em desenvolvimento, OpenRouter como fallback.
- Todo evento de canal grava em `outreach_touches` com dia da semana e hora — é esse histórico que o Agente de Copy lê.
- Skills (`SKILL.md`) são versionadas neste repo e sincronizadas para o Faro: o repo é a fonte de verdade, não o painel.
- **Nunca edite `vendor/`** para valer: é clone descartável. A mudança vive no fork (`vektor-faro`/`vektor-sellbird`) e entra em `patches/<fork>/`; `make update-forks` recria o vendor.
- Segredos de infraestrutura só no `.env` (gerado por `make setup`, `chmod 600`); chaves de provedor são cifradas no banco pelo painel do Faro. Não coloque chave de LLM/Cloudflare/Mercado Pago no `.env`.
- Toda mudança de serviço/porta/volume no compose precisa atualizar `docs/deploy.md` e o orçamento de RAM da Fase 1.

## Onde olhar

- Contrato real do Faro, modelos Prisma e restrições → `docs/faro.md`
- Arquitetura, fluxo ponta a ponta e regras de negócio → `planning.md`
- Fases, estrutura de pastas alvo e comandos de deploy → `roadmap.md`
- Deploy na VPS (hardening, .env, forks, TLS, backup) → `docs/deploy.md`
- Operação e incidentes (restore, RAM, WhatsApp, prévias) → `docs/runbook.md`
- Vocabulário, estados do lead e invariantes → `docs/context.md`
- Fórmula do score (pesos, tetos, bandas, casos de teste) → `docs/score.md`
- Modelos de LLM, preços, roteamento e fallback → `docs/models.md`
- Alertas de LLM (sinais, severidade, circuit breaker) → `docs/alerts.md`
- Decisões fechadas e perguntas em aberto → `docs/decisions.md`
- Inconsistências, riscos e lacunas de spec → `docs/analysis.md`
- Especificação executável de uma fase → `docs/tasks/fase-0N-*.md`

## Como trabalhar

1. Escolha a fase pela ordem de `docs/tasks/`; cada spec declara dependências.
2. Implemente só o escopo daquela fase. Se precisar furar a ordem, registre em `docs/decisions.md`.
3. Feche a fase quando **todos** os itens do "Critério de pronto" forem verificáveis — não quando o código compilar.
4. Se a implementação mudar uma regra, um estado ou uma decisão, atualize `docs/context.md` / `docs/decisions.md` no mesmo commit. Docs são a fonte de verdade compartilhada entre agentes.
5. Mudou o Faro/Sellbird? Commit no fork, `git format-patch` para `patches/`, atualize `forks.env` e rode `make update-forks && make build` antes de considerar pronto.
