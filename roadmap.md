> As fases abaixo estão detalhadas como specs executáveis em [`docs/tasks/`](./docs/tasks/). Este documento é a visão de estrutura e deploy. A integração com o Sellbird descrita aqui foi revista após inspecionar o repositório real — ver [`docs/analysis.md`](./docs/analysis.md).

Para que você possa simplesmente rodar `git clone`, configurar o `.env` e subir tudo com um único comando na sua **VPS Contabo** (Rocky Linux 9, 6 vCPU, 12 GB RAM, 200 GB NVMe), a melhor estrutura é um **monorepo orquestrador** (ex.: `vektor`) que traz o **Faro** como fork vendorizado em `vendor/faro` (ref pinada em `forks.env`, patches em `patches/faro/`) ao lado do seu **Sidecar Orquestrador**, das suas **Skills (`SKILL.md`)** e do **`docker-compose.yml` unificado** (PostgreSQL 16, Faro, sidecar, Beszel e Uptime Kuma). O **Sellbird** fica em fork separado (`vektor-sellbird`) e **fora do compose da v1** (D14/D42).

---

### Estrutura do Repositório (`vektor`)

```text
vektor/
├── .env.example                  # Variáveis de infraestrutura (Postgres, tokens de serviço, R2, Telegram)
├── docker-compose.yml            # Estende vendor/faro/docker-compose.yml; limites de RAM e rede vektor_net
├── Makefile                      # setup, up, migrate, backup, restore, logs, health, update-forks
├── forks.env                     # URLs e refs pinadas de vektor-faro e vektor-sellbird
├── scripts/
│   ├── bootstrap.sh              # Valida Docker, gera secrets, clona forks e aplica patches
│   ├── apply-patches.sh          # Aplica patches/<fork>/*.patch de forma idempotente
│   ├── update-forks.sh           # Atualiza vendor/ para forks.env e reaplica patches
│   ├── write-faro-env.sh         # Gera o .env mínimo que o Faro recebe
│   ├── backup-r2.sh              # Postgres + dados/ + sessão Baileys + vozes para o R2
│   ├── restore.sh                # Restore de banco e, opcionalmente, volumes
│   └── test-restore.sh           # Restore em banco temporário
├── patches/
│   ├── faro/                     # Patches do fork vektor-faro (0001-dockerignore, advisory lock...)
│   └── sellbird/                 # Patches do fork vektor-sellbird, fora do compose da v1
├── deploy/
│   └── Caddyfile                 # TLS do painel no profile proxy
├── vendor/                       # Clones gerados por make setup (não comitado)
│   ├── faro/
│   └── sellbird/                 # opcional (CLONE_SELLBIRD=1)
├── skills/                       # Skills versionadas e sincronizadas com /api/v1/skills
│   ├── vektor-gerador-site/
│   │   ├── SKILL.md              # Layout, SVGs, monograma fallback e contratos por nicho
│   │   └── contracts/            # Schemas JSON por segmento
│   └── vektor-copy-multicanal/
│       └── SKILL.md              # AIDA, D0/F1/F2 -> WhatsApp D+9 -> Instagram, lista negra
└── sidecar/                      # Motor especializado em Node.js / TypeScript
    ├── Dockerfile
    ├── package.json
    └── src/
        ├── workers/
        │   ├── expansion.ts      # Thompson Sampling + quarentena 90d + Faro Rastro/Places
        │   ├── enrichment.ts     # OpenSERP + score + Apollo + sonda SMTP
        │   ├── media-svg.ts      # Places/IG + Vision 5 classes + vtracer/svgo
        │   ├── site-builder.ts   # SKILL.md + Playwright + publicação no Faro
        │   └── cadence.ts        # SMTP/IMAP D0-D6 + Baileys D+9 + Fila IG
        ├── mail/
        │   └── smtp-imap.ts      # Envio, bounce e resposta; grava outreach_touches
        └── lib/
            ├── faro-client.ts
            ├── chromium-lock.ts
            ├── llm.ts
            └── score.ts

```

---

### Roadmap de Construção e Deploy (6 Fases)

#### Fase 1 — Fundação do Repositório & Infraestrutura Docker (Dias 1–2)

* **Objetivo:** Ter o `docker-compose.yml` e o `.env.example` prontos para subir todos os serviços base sem conflito de rede ou memória.
* **Entregáveis:**
1. Criar o repositório `vektor`, o fork `vektor-faro` e apontar `forks.env` para ele; `make setup` clona em `vendor/faro`.
2. Configurar o `docker-compose.yml` com:
* `postgres` (PostgreSQL 16 Alpine, limite `512M` RAM).
* `faro` + `faro-rastro` + `faro-whatsapp` conectados ao Postgres (`DATABASE_URL`).
* `sidecar` (build local de `./sidecar`, com motor de e-mail SMTP/IMAP próprio — D14).
* `beszel` (Hub + Agent montando `/var/run/docker.sock:ro` para telemetria da VPS Contabo).
* `uptime-kuma` para status pages e monitoramento interno/clientes.
* `sidecar` (build local de `./sidecar`).


3. Criar `scripts/bootstrap.sh` para gerar `APP_SECRET`, chaves internas, clonar os forks, aplicar patches e preparar o `.env`.



#### Fase 2 — Extensões de Dados e Painel no Faro (Dias 3–4)

* **Objetivo:** Preparar o schema do PostgreSQL compartilhado e expor os pontos de integração necessários no Faro.
* **Entregáveis:**
1. Adicionar ao `schema.base.prisma` do Faro as tabelas:
* `thompson_cells` (`nicho`, `regiao`, `alpha`, `beta`, `quarentena_ate`).
* `lead_media` (`negocio_id`, `origem`, `categoria` das 5 classes, `url`, `svg_content`).
* `outreach_touches` (`negocio_id`, `canal`, `tentativa`, `enviado_em`, `dia_semana_envio`, `hora_envio`, `respondeu_em`, `status`).
* `suppression_hashes` (`hash_sha256`).


2. Adicionar no painel do Faro a visualização de **Fila Assistida do Instagram** (leads pós-D+9 sem resposta no WhatsApp, exibindo copy gerada, print da prévia e botão *Marcar como enviado*).



#### Fase 3 — Motor de Inteligência, Enriquecimento e Mídia/SVG no Sidecar (Dias 5–7)

* **Objetivo:** Implementar a triagem rigorosa de leads e o pipeline visual antes de qualquer geração de página.
* **Entregáveis:**
1. **`workers/expansion.ts`:** Consulta fila disponível; se cobertura `< 5–7 dias`, roda *Thompson sampling* e aciona `POST /api/v1/rastro` no Faro.
2. **`workers/enrichment.ts`:** Consulta **OpenSERP** (descarta site ativo; pontua domínio apenas `MX`), calcula `score >= 60`, consulta **Apollo Grátis** apenas se faltar e-mail e valida via **sonda SMTP no micro-proxy**.
3. **`workers/media-svg.ts`:** Baixa fotos do Places + Instagram, classifica nas 5 categorias (`logo`, `simbolo`, `pessoas`, `local`, `produto_ou_servico`), vetoriza apenas `logo`/`simbolo` (`svgo`) e define fallback de monograma quando ausentes.



#### Fase 4 — Skills (`SKILL.md`), Agente de Site e Agente de Copy (Dias 8–10)

* **Objetivo:** Padronizar os prompts operacionais em `SKILL.md` versionados e conectar a fábrica de páginas e mensagens.
* **Entregáveis:**
1. Escrever `skills/vektor-gerador-site/SKILL.md` + contratos JSON por nicho (ex.: CRO para dentistas, cidade/bairro, SVGs e fotos aprovadas).
2. Escrever `skills/vektor-copy-multicanal/SKILL.md` (AIDA, regras de cada toque `D0`, `F1`, `F2`, transição para WhatsApp no `D+9` e Instagram, respeitando a lista negra do Faro).
3. Criar script de sincronização no startup do Sidecar que envia/atualiza os `SKILL.md` no Faro via `/api/v1/skills`.
4. Implementar **`workers/site-builder.ts`** (gera HTML -> audita com Playwright/Vision respeitando o `chromium-lock.ts` -> publica prévia no Cloudflare Pages via Faro API).



#### Fase 5 — Motor de e-mail próprio (SMTP/IMAP) & Cadência Escalada (Dias 11–12)

* **Objetivo:** Fechar o loop automático entre e-mail frio, WhatsApp Baileys e pós-venda.
* **Entregáveis:**
1. **`workers/cadence.ts`:** envia os 3 e-mails (`D0`, `D+3`, `D+6`) pelo motor SMTP/IMAP próprio (D14) e trata respostas/bounces gravando em `outreach_touches`.
2. **Regra de Escalada (`D+9` ou *Hard Bounce*):** Ao atingir `D+9` sem resposta (ou *hard bounce*), o Sidecar chama a validação Baileys do Faro; se válido, aciona o **Agente de Copy** para WhatsApp e agenda o envio; se inválido/sem resposta, move para a **Fila Instagram**.
3. **Pós-Venda Automático:** Conectar o evento de pagamento aprovado do Mercado Pago (Faro) ao envio do link do **Tally.so** e ao cadastro do site no monitoramento do próprio Faro (`Site`).



#### Fase 6 — Homologação e Checklist de Deploy na VPS Contabo (Dia 13)

Quando o repositório estiver pronto, o deploy na VPS Contabo limpa se resume a **4 comandos**:

```bash
# 1. Clonar o repositório completo na VPS
git clone --recurse-submodules https://github.com/seu-usuario/vektor.git /opt/vektor
cd /opt/vektor

# 2. Preencher chaves e domínios (Postgres, Cloudflare, Mercado Pago, OpenRouter, Proxy SMTP, Telegram)
cp .env.example .env && nano .env

# 3. Subir toda a stack, rodar migrações Prisma e sincronizar as Skills
make setup && make up

# 4. Ativar cron de backup diário do Postgres + sessões WhatsApp para o Cloudflare R2
make install-cron

```

**Checklist Final Pós-Subida (15 minutos):**

* [ ] Escanear o QR Code do WhatsApp (Baileys) no painel do Faro.
* [ ] Configurar as 3 caixas de e-mail aquecidas e registros SPF/DKIM/DMARC no provedor (Hostinger).
* [ ] Validar no **Beszel** que a RAM em repouso está abaixo de `1.8 GB` e os alertas no Telegram estão ativos.
* [ ] Verificar o monitoramento de `Site` no Faro e rodar 1 lead de teste ponta a ponta em modo seguro.