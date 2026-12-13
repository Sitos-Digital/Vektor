# Patches do Sellbird (`vektor-sellbird`)

Upstream: `ethanplusai/sellbird` — AGPL-3.0.
Base: **v0.5.0** (`8c743f1c475f61f7b2c04e50501cf6938a126ed6`).

**O Sellbird não sobe no compose da v1.** D14 mantém o motor de e-mail próprio
(SMTP/IMAP) no sidecar; D42 registra o fork separado para patches e
experimentos. Os patches abaixo ficam prontos para quando/se ele entrar.

| Patch | O que muda |
| :--- | :--- |
| `0001-eventos-email.patch` | Acrescenta os eventos `email.sent` (enviado pelo outbox) e `email.bounced` (bounce casado com um prospect) a `EVENT_TYPES`, ao emissor e à documentação. É o que permite ao sidecar gravar `outreach_touches` com envio/bounce. |
| `0002-healthcheck.patch` | Adiciona `GET /healthz` público (sem token, sem dados) e o libera no `DashboardGuard`, para healthcheck de Docker/Beszel. |

## Limites que continuam valendo

- Webhooks disponíveis no upstream: `lead.created`, `reply.received`,
  `meeting.booked`, `stage.changed`; os patches acrescentam `email.sent` e
  `email.bounced`, mas **não** `email.opened` (D41).
- O dashboard continua em loopback; para rodar em container é preciso um
  proxy/túnel e o bind correto.
- Exige assinatura Claude/Codex (`brain.provider`) e checkout montado.
- Patches devem morar neste diretório, no fork, nunca em `vendor/`.

Aplicação: `make fork-sellbird` clona em `vendor/sellbird` e aplica; o compose
da v1 continua sem o serviço.
