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

## Rotina semanal

- [ ] `make backup` + conferir o objeto no R2.
- [ ] `make test-restore`.
- [ ] `make health` e RAM no Beszel.
- [ ] Revisar bounces e respostas (quando a cadência existir).
- [ ] Conferir `docker stats` e disco.
- [ ] Revisar alertas do Telegram e logs de erro.
