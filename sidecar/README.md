# sidecar

Motor especializado do vektor. Implementa os workers, os clientes externos e o
motor de e-mail próprio; o Faro continua sendo o painel/API.

## Workers

| Worker | Arquivo | Papel |
| :--- | :--- | :--- |
| `expansion` | `src/workers/expansion.ts` | Fila < 5–7 dias → Thompson sampling → `POST /api/v1/rastro`; vazio põe a célula em quarentena. |
| `enrichment` | `src/workers/enrichment.ts` | OpenSERP/site/MX, score `score_v1`, Apollo condicional, sonda SMTP. |
| `media` | `src/workers/media-svg.ts` | Places/Instagram, 5 categorias via Vision, `lead_media` e SVG opcional. |
| `site-builder` | `src/workers/site-builder.ts` | Modelo por nicho + prévia + auditoria Playwright/Vision + publicação. |
| `cadence` | `src/workers/cadence.ts` | D0/F1/F2, IMAP de resposta/bounce, escalada WhatsApp e Fila Instagram. |
| `maintenance` | `src/workers/maintenance.ts` | Expira prévias e anonimiza contatos após 90 dias. |

`src/workers/runner.ts` agenda todos por intervalo, evita sobreposição e expõe
status em `GET /workers`.

## Libs

- `faro-client.ts` — cliente tipado de `/api/v1` (Bearer, retry, timeout).
- `llm.ts` + `models.ts` — Zen/OpenRouter, fallback, circuit breaker, orçamento
  por lead/mês e registro em `llm_calls`.
- `score.ts` — `score_v1`, com testes em `tests/score.test.ts`.
- `db.ts` — pool, fila `FOR UPDATE SKIP LOCKED`, `outreach_touches`, mídia e
  células Thompson.
- `chromium-lock.ts` — advisory lock compartilhado com o rastro (D19/D37).
- `optout.ts` / `supressao.ts` — token e hashes idênticos aos do Faro.
- `copy.ts`, `audit.ts`, `skills.ts`, `telegram.ts`, `thompson.ts`.

## E-mail

`src/mail/smtp-imap.ts` usa SMTP/IMAP por caixa (`EMAIL_BOXES` JSON), com
sticky sender, teto diário, janela comercial, `List-Unsubscribe` e leitura de
respostas/bounces. Sem `EMAIL_BOXES`, a cadência fica desligada.

## Rodar

```bash
npm install
npm run typecheck
npm test
npm run build
DATABASE_URL=... SIDECAR_DRY_RUN=1 FARO_API_KEY=... npm start
```

No compose, `SIDECAR_DRY_RUN=1` é o padrão seguro: os workers não enviam
e-mail, não chamam LLM e não coletam até você trocar para `0`.
