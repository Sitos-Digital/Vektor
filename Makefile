SHELL := /bin/bash
COMPOSE ?= docker compose
.DEFAULT_GOAL := help

.PHONY: help setup deploy up up-proxy up-monitoring down restart recreate build pull ps logs logs-faro logs-sidecar migrate shell psql health backup restore test-restore patch update-forks fork-sellbird install-cron notify config

help: ## Lista os comandos
	@echo "vektor — comandos de deploy"
	@echo
	@echo "  make setup           gera .env, clona os forks pinados e aplica patches"
	@echo "  make up              sobe Postgres, Faro, sidecar e Beszel hub"
	@echo "  make recreate        recria containers após mudar .env/vendor"
	@echo "  make up-proxy        sobe o Caddy com TLS do painel"
	@echo "  make up-monitoring   sobe Beszel agent + Uptime Kuma (preencha BESZEL_KEY)"
	@echo "  make health          testa API, Postgres, sidecar e RAM"
	@echo "  make backup          dump do Postgres + volumes, envia ao R2 se configurado"
	@echo "  make restore FILE=backups/postgres-....dump [--volumes]"
	@echo "  make test-restore    restaura o último dump em banco temporário"
	@echo "  make migrate         aplica o schema do Prisma no Postgres"
	@echo "  make update-forks    atualiza vendor/ para os refs de forks.env e reaplica patches"
	@echo "  make install-cron    agenda o backup diário"
	@echo "  make notify TEXTO=.. testa o alerta no Telegram"
	@echo

setup: ## Gera .env, clona forks e aplica patches
	bash scripts/bootstrap.sh

deploy: setup build up migrate health ## Setup + build + up + migrate + health

up: ## Sobe a stack base
	@test -f .env || (echo "falta .env: rode 'make setup'"; exit 1)
	$(COMPOSE) up -d --remove-orphans

up-proxy: ## Sobe Caddy (TLS do painel; exige PAINEL_DOMINIO/ACME_EMAIL)
	@test -f .env || (echo "falta .env: rode 'make setup'"; exit 1)
	$(COMPOSE) --profile proxy up -d --remove-orphans

up-monitoring: ## Sobe Beszel agent + Uptime Kuma
	@test -f .env || (echo "falta .env: rode 'make setup'"; exit 1)
	$(COMPOSE) --profile monitoring up -d --remove-orphans

down: ## Para a stack (preserva volumes)
	$(COMPOSE) --profile proxy --profile monitoring down

restart: ## Reinicia os containers
	$(COMPOSE) restart

recreate: ## Recria containers (aplica mudanças de .env/vendor)
	$(COMPOSE) up -d --force-recreate --remove-orphans

build: ## Constrói as imagens locais (Faro + sidecar)
	@test -d vendor/faro || (echo "vendor/faro ausente: rode 'make setup'"; exit 1)
	$(COMPOSE) build

pull: ## Baixa imagens de terceiros
	$(COMPOSE) pull

ps: ## Status dos containers
	$(COMPOSE) ps

logs: ## Logs de tudo (segue)
	$(COMPOSE) logs -f --tail=200

logs-faro: ## Logs do painel e serviços do Faro
	$(COMPOSE) logs -f --tail=200 sistema rastro whatsapp voz

logs-sidecar: ## Logs do sidecar
	$(COMPOSE) logs -f --tail=200 sidecar

migrate: ## Aplica o schema do Prisma no Postgres
	$(COMPOSE) exec -T sistema node scripts/db.mjs

shell: ## Shell dentro do container do painel
	$(COMPOSE) exec sistema sh

psql: ## psql interativo no banco do Faro
	$(COMPOSE) exec postgres sh -lc 'psql -U "$$POSTGRES_USER" -d "$$POSTGRES_DB"'

health: ## Diagnóstico rápido (API, Postgres, sidecar, RAM, disco)
	bash scripts/healthcheck.sh

backup: ## Backup local + upload ao R2 (se configurado)
	bash scripts/backup-r2.sh

restore: ## Restaura um dump: make restore FILE=backups/postgres-....dump [ARGS=--volumes]
	@test -n "$(FILE)" || (echo "uso: make restore FILE=backups/postgres-....dump [ARGS=--volumes]"; exit 1)
	bash scripts/restore.sh "$(FILE)" $(ARGS)

test-restore: ## Restaura o último dump em banco temporário e valida
	bash scripts/test-restore.sh "$(FILE)"

patch: ## Reaplica os patches do fork Faro
	bash scripts/apply-patches.sh faro

update-forks: ## Atualiza vendor/ para forks.env (FORCE=1 descarta alterações locais)
	FORCE=$(FORCE) bash scripts/update-forks.sh

fork-sellbird: ## Clona o fork do Sellbird em vendor/sellbird (fora do compose)
	CLONE_SELLBIRD=1 bash scripts/bootstrap.sh

install-cron: ## Agenda make backup diário no crontab
	bash scripts/install-cron.sh

notify: ## Envia mensagem ao Telegram: make notify TEXTO="teste"
	@test -n "$(TEXTO)" || (echo "uso: make notify TEXTO=\"teste\""; exit 1)
	bash scripts/notify-telegram.sh "$(TEXTO)"

config: ## Valida e imprime o compose resolvido
	$(COMPOSE) config
