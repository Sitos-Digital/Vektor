# Pendências do deploy

Estado em 2026-12-15: stack base + Caddy (`https://painel.getsitos.digital`) no ar,
`/` redireciona para `/entrar` (operador já criado). O que falta abaixo está em
ordem de prioridade.

## 1. Backup no R2

- [x] Corrigir `AWS_ACCESS_KEY_ID` e validar upload para o R2 (feito uma vez).
- [x] **Reincidência corrigida:** Access Key de 32 caracteres restaurada;
      upload de 20261215T170515Z confirmado no R2 (todos os arquivos).
- [x] Testar restore: `make test-restore` (31 tabelas, ~12 s) sem erro.
- [x] `make restore` completo cronometrado (79,8 s) com volumes: banco, config e
      sessão do WhatsApp intactos; Caddy/monitoring ressubidos.

## 2. Painel do Faro

Acessar `https://painel.getsitos.digital/entrar` e conferir:

- [x] **Conexões**: Cloudflare Pages (`faro-previas`), Mercado Pago, LLM,
      Serper/Google Places e Apollo conferidos.
- [x] **Chaves de API**: criar a chave Bearer do sidecar e colocar em
      `FARO_API_KEY` no `.env`.
- [x] **WhatsApp**: conectado (554599095696).
- [x] **Rastro**: confirmado (`GOOGLE_MAPS_HEADLESS=1`, limite horário).

## 3. Variáveis ainda vazias no `.env`

Preencher e depois rodar `make setup` (se necessário) e `make recreate`:

- [x] `FARO_API_KEY`
- [x] `OPENSERP_URL` / `OPENSERP_API_KEY`
- [x] `APOLLO_API_KEY`
- [x] `GOOGLE_PLACES_API_KEY` — deixado vazio por enquanto (opcional; só para fotos).
- [x] `EMAIL_BOXES` (3 caixas Hostinger SMTP/IMAP) — `lucas@`, `team@` e
      `hello@` autenticando em SMTP e IMAP.
- [x] `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID`
- [x] `BESZEL_KEY` / `BESZEL_TOKEN`

## 4. Ligar o sidecar

- [x] `SIDECAR_DRY_RUN=0` e `make recreate` aplicados.
- [x] `make logs-sidecar`: 7 workers rodando, skills sincronizadas e as 3
      caixas autenticando em SMTP/IMAP.

## 5. Monitoramento (opcional)

- [x] Cloudflare: registro DNS `A` `beszel.getsitos.digital` → VPS criado;
      Caddy emitiu o TLS e o subdomínio responde HTTP 200.
- [x] Beszel: `https://beszel.getsitos.digital` no ar; `BESZEL_KEY` e
      `BESZEL_TOKEN` preenchidos e agent conectado ao hub.
- [x] `make up-monitoring` (Beszel agent + Uptime Kuma subiram).
- [x] Configurar notificação do Beszel no Telegram.
- [x] Testar alerta: `make notify TEXTO="teste do vektor"` (enviado).

## 6. Homologação ponta a ponta (Fase 6)

- [x] Coleta → score → prévia publicada no Cloudflare Pages: 3 prévias de
      teste publicadas, HTTP 200 com `X-Robots-Tag: noindex` e eventos ABRIU
      registrados.
- [x] **LLM:** cadeia reordenada para OpenRouter antes do Zen (decisão D24
      revisada); DENTAL STUDIO gerou e publicou após 2 tentativas (a 1ª foi
      reprovada pela auditoria visual). Zen segue sem saldo, mas só como fallback.
      Também passou a registrar `usage.cost` do OpenRouter em `llm_calls`.
- [x] Skills `lp-aida-high-conversion` e `ui-craft` aplicadas no `site-builder`
      (com `references/`); modelo por lead corrigido (não reutiliza HTML antigo).
- [x] Imagens e avaliações reais do Google Maps via Playwright (com lock global
      do Chromium), salvas em `lead_media` e `lead_reviews`; prévias com
      `X-Robots-Tag: noindex` e fotos/avaliações reais.
- [x] Tema/anti-slop: tokens no `:root`, validações de tokens/copy/fotos/
      avaliações; `SITE_TEMA` configurável.
- [x] LLM padrão: OpenRouter `tencent/hy4-flash` (mais barato; ~R$ 0,04/geração),
      com reasoning desativado, retry em resposta vazia e `usage.cost` gravado.
- [x] Expiração testada: prévia vencida foi trocada no Cloudflare por
      "Prévia fora do ar", status `DESCARTADA`, negócio `DESCARTADO` (motivo
      `outro`; o Faro não tem motivo `previa_expirada`).
- [x] Idempotência do `site-builder`: leads presos em `gerando_site` há mais de
      `SITE_BUILDER_STALE_MS` (10 min) voltam para `midia_pronta`; testado.
- [x] `lead_reviews` adicionada ao schema do Faro via
      `patches/faro/0007-lead-reviews.patch`; `make migrate` preservou os dados
      e índices. `apply-patches.sh` idempotente com fallback `-C1`.
- [x] Cadência (parcial): D0 real enviado para `hello@getsitos.digital` via
      caixa-2; resposta via IMAP marcou `RESPONDEU`/`conversaPausada`; hard
      bounce marcou `bounce_hard` e enfileirou Instagram; opt-out público gravou
      supressão e moveu para `DESCARTADO/optout`. Corrigido deadlock do IMAP
      (STORE durante FETCH) e coluna `"conversaPausada"` no SQL.
- [ ] Cadência (restante): validar F1/F2/D+9, retenção de 90 dias e envio real
      de WhatsApp/Instagram.
- [ ] Pós-venda: webhook aprovado confirmado (PATCH de cobrança PAGA moveu o
      negócio para `FECHADO` com `valorFechado`), mas falta implementar o envio
      do Tally.so, criação automática de `Cliente` e publicação do site em
      projeto Pages próprio do cliente.
- [x] Restore cronometrado feito (79,8 s) com volumes e WhatsApp intactos.
- [ ] Conferência de RAM (< 1,8 GB em repouso, < 3,5 GB no pico do Chromium);
      containers somam ~850 MB, mas o host mede ~3,3 GB usados (inclui
      `opencode`, `dockerd` e cache). Revisar orçamento ou medir no Beszel em
      repouso sem sessão de desenvolvimento.

## 7. Git e SSH

- [ ] Commitar/pushar as mudanças locais: `docker-compose.yml`,
      `patches/faro/0006-dockerfile-build-postgres.patch`, modo executável de
      `scripts/*`, `scripts/hardening-rocky10.sh`, `deploy/Caddyfile`, `.env.example`,
      `sidecar/src/lib/clients/openserp.ts`, `sidecar/src/lib/db.ts`,
      `sidecar/src/lib/llm.ts` e este arquivo.
- [ ] Se for usar o fork `Sitos-Digital/vektor-faro`, subir o commit com o
      patch 0006 e atualizar `FARO_REF` em `forks.env`.
- [ ] Colocar a chave pública SSH de `lucas` em
      `/home/lucas/.ssh/authorized_keys` e rodar
      `sudo bash scripts/hardening-rocky10.sh` de novo para desabilitar
      `PasswordAuthentication`.
