# Runbook de operação

Comandos de rotina e resposta a incidentes na VPS. Para o primeiro deploy,
veja [`deploy.md`](./deploy.md). Os caminhos assumem `/opt/vektor`.

## Comandos básicos

```bash
cd /opt/vektor

make ps                  # status
make health              # API + Postgres + sidecar + RAM + disco
make logs                # tudo (segue)
make logs-faro           # sistema, rastro, whatsapp, voz
make logs-sidecar
docker stats --no-stream # CPU/RAM por container
docker compose exec postgres psql -U vektor -d faro   # SQL interativo
```

Subir, parar e reiniciar:

```bash
make up                  # stack base
make up-proxy            # Caddy (TLS)
make up-monitoring       # Beszel agent + Kuma
make down                # para tudo, preserva volumes
docker compose restart sistema
```

## Backup e restore

```bash
make backup                         # dump + volumes + R2
make test-restore                   # último dump em banco temporário
make restore FILE=backups/postgres-20261213T031700Z.dump            # só banco
make restore FILE=backups/postgres-20261213T031700Z.dump ARGS=--volumes  # + dados/sessão/vozes
```

O restore para a aplicação, derruba conexões, recria o banco vazio, restaura,
roda `ANALYZE` e sobe de novo. Se restaurar `sessao`, o WhatsApp pode exigir
novo QR se a sessão tiver expirado. **Sempre** teste em `faro_restore_test`
antes de um restore em produção.

## RAM alta (Beszel/alerta)

1. Identifique o consumidor:
   ```bash
   docker stats --no-stream --format 'table {{.Name}}\t{{.MemUsage}}\t{{.CPUPerc}}'
   make health
   ```
2. O rastro é o maior consumidor. Se não houver coleta em andamento:
   ```bash
   docker compose restart rastro
   ```
3. Se for pico de auditoria do sidecar, pare a geração e investigue:
   ```bash
   docker compose logs --tail=200 sidecar
   ```
4. Confirme o alvo: **< 1,8 GB em repouso**, **< 3,5 GB no pico**. Acima de
   3,5 GB, reduza `RASTRO_LIMITE_HORA`, pare a auditoria e reinicie.
5. Se a VPS estiver sem swap ou com swap cheio, reinicie o container que
   consome mais; não reinicie o Postgres sem antes conferir o backup.

## Disco cheio

```bash
df -h /
docker system df
```

- Rode `make backup` e confirme o R2 antes de apagar qualquer coisa.
- `backups/` mantém 14 dias; ajuste `BACKUP_RETENCAO_DIAS`.
- `docker image prune -f` remove imagens antigas; `docker builder prune -f`
  limpa cache de build. **Nunca** `docker system prune --volumes` (apaga
  Postgres e sessão).
- Logs dos containers têm rotação de 10 MB × 3.

## Postgres não sobe / aplicação sem banco

```bash
docker compose logs --tail=200 postgres
docker compose exec postgres pg_isready -U vektor -d faro
df -h /
```

- Se o volume corrompeu, restaure o último dump antes de recriar
  `vektor_postgres_data`. **Não** remova o volume cegamente.
- Após restore, `make migrate` aplica o schema do Prisma.

## Chromium/rastro travado

```bash
docker compose restart rastro
```

O advisory lock do Chromium é do Postgres (`pg_try_advisory_lock`) e é liberado
quando o processo cai; não há lock órfão em memória. Se o rastro repetir
captcha, abra a janela pelo painel (Conexões → Rastro) ou reinicie.

## WhatsApp desconectado ou número banido

```bash
docker compose stop whatsapp
docker compose logs --tail=200 whatsapp
```

- Reconectar: suba de novo e escaneie o QR no painel. A sessão está em
  `vektor_sessao`.
- Trocar de número (D10):
  ```bash
  make backup
  docker compose stop whatsapp
  docker volume rm vektor_sessao   # destrutivo: só com backup e confirmação
  docker compose up -d whatsapp
  # escaneie o QR do número novo no painel
  ```
- Número novo entra em rampa; mantenha as travas do Faro (modo teste, limite
  diário, intervalo, lista negra). Banido = não reaproveite o número para
  prospecção.

## Rotacionar caixa de e-mail

O motor SMTP/IMAP é do sidecar (D14), ainda não implementado. Quando existir:

1. Pause a cadência dos leads naquela caixa.
2. Aqueça a caixa nova por 6 semanas (10–15/dia → 30–35/dia).
3. Confirme SPF/DKIM/DMARC no domínio de envio.
4. Atualize as credenciais no `.env`/painel e reinicie o sidecar.
5. Só remova a caixa antiga após 30 dias sem envios e com respostas migradas.

## Expirar prévias

O job automático é do sidecar (D18, ainda não implementado). Manualmente, com
uma chave Bearer:

```bash
CHAVE="..."
# lista prévias por negócio
curl -s "https://painel.seudominio.com/api/v1/previas?negocioId=ID" \
  -H "Authorization: Bearer $CHAVE"

# tira do ar
curl -s -X PATCH "https://painel.seudominio.com/api/v1/previas/ID" \
  -H "Authorization: Bearer $CHAVE" \
  -H "Content-Type: application/json" \
  -d '{"publicar":false}'
```

A prévia nasce com `expiraEm` de 30 dias e `noindex`; o `PATCH` é o que remove
do Cloudflare. O site pago **não** expira e **não** é `noindex`.

## Chave de LLM inválida / provedor fora

Ver [`alerts.md`](./alerts.md). Resposta curta:

- `401/403` em qualquer chamada: **pare os workers** e troque a chave no
  painel (Conexões → LLM). Não deixe retry em loop.
- Provedor indisponível: o fallback do `docs/models.md` entra; se não houver
  fallback saudável, pause a geração de site/cadência e registre o incidente.
- Custo por lead estourou R$ 2,00: a geração para e registra o motivo; não
  force uma nova tentativa.

## Prévia ou site pago fora do ar

```bash
curl -I https://previa-ou-site.pages.dev
docker compose logs --tail=200 sistema
```

- Prévia: confira `expiraEm`, `status` e `publicar` via `/api/v1/previas`.
- Site pago: o monitoramento é o `Site`/`SiteChecagem` do Faro; abra a ficha do
  cliente. O Uptime Kuma **não** é a fonte de verdade para sites de clientes.
- Cloudflare Pages fora: verifique status do provedor e o token em Conexões.

## Restore de desastre (VPS perdida)

1. Provisione a VPS e siga `deploy.md` até `make setup`.
2. Preencha o `.env` com os **mesmos** `POSTGRES_PASSWORD` e `APP_SECRET` do
   ambiente antigo (sem isso, o banco restaura mas as chaves cifradas não).
3. Baixe do R2 o dump, `globals`, `dados` e `sessao` mais recentes.
4. `make restore FILE=.../postgres-....dump ARGS=--volumes`.
5. `make up`, `make health`, escaneie o QR se a sessão expirou.
6. Rode um lead de teste e confirme o checkout em modo seguro.

## Testes por fase

Cada fase tem um script próprio em `scripts/test-fase-0N.sh`. Rodar a fase N
**sempre executa antes as fases 1..N-1** e para no primeiro pré-requisito
reprovado; não existe atalho para pular etapa.

```bash
make test-fase-1   # Fase 1 — extração de leads (Thompson, coleta, quarentena, dedupe)
make test-fase-2   # Fase 1 + Fase 2 — enriquecimento (OpenSERP, score, hard-stop, Apollo/SMTP)
make test-fase-3   # Fases 1..2 + Fase 3 — geração do site (skills, mídia, lock, prévia)
make test-fase-4   # Fases 1..3 + Fase 4 — copy por canal (dados do lead, histórico, lista negra)
make test-fase-5   # Fases 1..4 + Fase 5 — envio de e-mail/WhatsApp (mock + email catcher)
make test-fase-6   # Fases 1..5 + Fase 6 — handler de resposta e notificação (mocks)
make test-fase-7   # Fases 1..6 + Fase 7 — métricas e monitoramento
make test-fases    # equivalente à Fase 7 (todas em sequência)
```

Os scripts rodam na VPS com a stack no ar (`make up`) e exigem `.env` e
`vendor/faro`. Eles criam registros temporários com prefixo `Teste Fase` e os
removem ao final. A Fase 3 abre a prévia publicada com Playwright sob o
advisory lock do Chromium (use `VEKTOR_TESTE_PULAR_PLAYWRIGHT=1` para pular).
As Fases 5 e 6 usam mock HTTP do Faro e um catcher SMTP em memória; a Fase 6
também usa um banco temporário e captura o Telegram sem chamar a API real. A
Fase 6 só envia mensagem real no Telegram com `VEKTOR_TESTE_TELEGRAM=1`.
Para depurar o encadeamento, cada script aceita `VEKTOR_TESTE_SEM_DEPS=1`
(uso interno; não use para considerar uma fase aprovada sozinha).

### Windows 11 (PowerShell)

No Windows 11, com Docker Desktop (containers Linux) e a stack no ar, use a
versão auxiliar em `scripts/win/` — não exige `make` nem Bash para testar:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\win\test-fase-01.ps1
# ... até test-fase-07.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\win\test-fases.ps1
```

Cada `test-fase-0N.ps1` também executa antes as fases 1..N-1. Detalhes e flags
em `scripts/win/README.md`. O `make setup`/backup/restore continua em Bash
(Git Bash/WSL ou Docker Compose v2 no Windows).

## Rotina semanal

- [ ] `make backup` + conferir o objeto no R2.
- [ ] `make test-restore`.
- [ ] `make health` e RAM no Beszel.
- [ ] Revisar bounces e respostas (quando a cadência existir).
- [ ] Conferir `docker stats` e disco.
- [ ] Revisar alertas do Telegram e logs de erro.
