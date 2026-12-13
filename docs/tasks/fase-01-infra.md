# Fase 1 — Fork do Faro, Postgres e stack base

**Objetivo:** um clone limpo sobe Faro + Postgres + sidecar vazio, com um caminho de deploy só, dentro do orçamento de RAM.

**Depende de:** nada. Q8 decidida: fork em repositório separado (`vektor-faro`).

> **Estado (2026-12-13):** o esqueleto de deploy está no repo — compose,
> `Makefile`, scripts de backup/restore, sidecar mínimo, forks vendorizados e
> documentação. Os patches de schema, advisory lock, opt-out e Fila Instagram
> (Faro) e de eventos/healthcheck (Sellbird) já estão prontos e aplicáveis.
> Checkbox marcado = arquivo/configuração existe; **ainda não houve homologação
> em VPS real** (primeiro `make up`, schema no Postgres, teste de RAM e restore
> cronometrado). Critério de pronto continua em aberto.

## Entregáveis

- [ ] Fork do Faro em **repositório separado** (`vektor-faro`), com `upstream` apontando para o original e commit pinado (`33ecb43`, v0.4.0). Patches iniciais: `.dockerignore` (contexto de build) e advisory lock no `servicos/rastro` (D37).
- [x] Um único `docker-compose.yml` no vektor que **estende** o do Faro (serviços `sistema`, `rastro`, `whatsapp`, `voz`) em vez de reescrevê-lo.
- [ ] `postgres` 16 na rede `vektor_net` e `DATABASE_URL` com `@prisma/adapter-pg`; `npm run db` cria o schema no Postgres sem erro. *(configurado; falta validar o schema em runtime)*
- [x] Estratégia de segredos documentada: o Faro gera `.env` e cifra chaves de provedor no banco (AES-256). O `.env` do vektor só carrega o que o compose precisa (`APP_SECRET`, `DATABASE_URL`, tokens de serviço, `MONITOR_TOKEN`).
- [x] `deploy.resources.limits` por container; soma de tetos ~7,9 GB (stack completa) para a VPS de referência de **6 vCPU / 12 GB RAM**.
- [x] Volumes persistentes: `postgres_data`, `faro_dados`, `sessao` (WhatsApp), `rastro`, `voz`, `beszel_data`.
- [x] `Makefile`: `setup`, `up`, `down`, `migrate`, `logs`, `backup`, `restore`, `ps`.
- [x] `scripts/backup-r2.sh`: dump do Postgres + `dados/` + sessão Baileys para o R2.
- [x] `sidecar/` com `Dockerfile`, `package.json`, `tsconfig.json` (`strict`) e um `start` que conecta no Postgres e loga OK.
- [ ] Beszel (hub + agent com `docker.sock:ro`) e alerta no Telegram. Uptime Kuma só para serviços **internos**, se for mantido. *(serviços no compose; alerta não testado)*
- [ ] Canal de alertas do sidecar: bot do Telegram com token, chat de destino e teste de mensagem; usado por `docs/alerts.md`. *(variáveis documentadas; falta testar)*

## Fora de escopo

Tabelas de domínio, workers, skills, qualquer regra de prospecção.

## Critério de pronto

1. `git clone` → `cp .env.example .env` → `make setup && make up` sobe tudo e `GET /api/v1` responde o mapa da API.
2. Uma chave de API criada no painel autentica `GET /api/v1/negocios` com Bearer.
3. Publicar uma prévia de teste chega ao Cloudflare e abre em URL pública.
4. Beszel mostra RAM em repouso **abaixo de 1,8 GB**.
5. `make down && make up` preserva banco, sessão de WhatsApp e `dados/`.
6. `make backup` gera um dump restaurável; `make restore` devolve o banco em ambiente de teste.
7. Nenhuma variável usada pelo compose fica fora do `.env.example`.

## Notas

- Não duplique o compose do Faro: se precisar mudar um serviço, use `extends` ou um override.
- O rastro é o maior consumidor de RAM. Meça com ele parado e rodando; o número que importa é o segundo.
