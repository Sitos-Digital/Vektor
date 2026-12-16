# Testes por fase no Windows 11 (PowerShell)

Versão auxiliar dos testes de `scripts/test-fase-0N.sh` para Windows 11.
Usa o PowerShell 5.1 nativo + Docker Desktop (containers Linux) e reaproveita
os mesmos testes JS de `scripts/test-apoio/*.mjs` dentro do container do
sidecar.

## Pré-requisitos

- Windows 11 com PowerShell 5.1 ou superior.
- Docker Desktop iniciado, com **Linux containers** e Docker Compose v2
  (`docker compose version` funcionando).
- Stack no ar (`make up` via Git Bash/WSL, ou `docker compose up -d`).
- `.env` e `vendor/faro` presentes (gerados pelo `make setup`).

## Como rodar

Cada fase N executa antes as fases 1..N-1 e para no primeiro pré-requisito
reprovado:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\win\test-fase-01.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\win\test-fase-02.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\win\test-fase-03.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\win\test-fase-04.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\win\test-fase-05.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\win\test-fase-06.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\win\test-fase-07.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\win\test-fases.ps1
```

Se a política de execução permitir, também vale:

```powershell
.\scripts\win\test-fase-01.ps1
```

| Fase | Script | Conteúdo |
|---|---|---|
| 1 | `test-fase-01.ps1` | Extração de leads: Thompson, quarentena, coleta, supressão e dedupe |
| 2 | `test-fase-02.ps1` | Enriquecimento: score, hard-stop, MX, OpenSERP/Apollo/SMTP |
| 3 | `test-fase-03.ps1` | Geração do site: skills, mídia, lock do Chromium, prévia publicada |
| 4 | `test-fase-04.ps1` | Copy por canal: dados do lead, histórico, lista negra |
| 5 | `test-fase-05.ps1` | Envio de e-mail/WhatsApp com mock HTTP do Faro + email catcher SMTP |
| 6 | `test-fase-06.ps1` | Handler de resposta e notificação (mocks + banco temporário) |
| 7 | `test-fase-07.ps1` | Métricas, custos, alertas, Beszel, RAM e disco |

## Flags úteis

```powershell
$env:VEKTOR_TESTE_PULAR_PLAYWRIGHT = "1"   # pula a visita Playwright na Fase 3
$env:VEKTOR_TESTE_TELEGRAM = "1"           # envia mensagem real no Telegram na Fase 6
$env:VEKTOR_TESTE_SEM_DEPS = "1"           # uso interno de depuração; não use para aprovar fase isolada
```

Os scripts de setup/backup/restore (`scripts/*.sh`) continuam em Bash e não
foram portados; para `make setup`, use Git Bash/WSL ou Docker Compose v2 no
Windows. Esta pasta cobre os testes das 7 fases.
