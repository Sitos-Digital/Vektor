# Fase 5 — Cadência, escalada e pós-venda

**Objetivo:** fechar o ciclo e-mail → WhatsApp → Instagram assistido e ligar a conversão ao onboarding — com um motor de e-mail que o sidecar controla.

**Depende de:** Fase 4; D14 e D23 (SMTP/IMAP próprio, interesse legítimo).

> **Estado:** implementação inicial em `sidecar/src/workers/cadence.ts`,
> `sidecar/src/mail/smtp-imap.ts`, `sidecar/src/lib/copy.ts` e
> `sidecar/src/workers/maintenance.ts`. Caixas reais, IMAP, Baileys e
> pós-venda ainda não foram homologados.

## Entregáveis

- [ ] Motor de e-mail no sidecar (SMTP de envio + IMAP de resposta/bounce) na **Hostinger**, em **domínio separado do produto**, com: 3 caixas, sticky sender, teto diário por caixa, janela comercial, `List-Unsubscribe` e opt-out em um clique.
- [ ] Rampa de aquecimento: 10–15/caixa/dia nas semanas 1–2, 20–25 nas 3–4, 30–35 nas 5–6; o piloto opera a **120 leads/semana** (~17/dia) e 300/semana fica como teto pós-expansão.
- [ ] Bloqueio de envio sem aprovação nas **20 primeiras prévias**: o worker só dispara D0 se a prévia estiver `APROVADA`.
- [ ] **Aviso de origem** no D0 (como o contato foi encontrado) e rodapé padrão nos três e-mails, conforme D23.
- [ ] `workers/cadence.ts`: agenda D0 / D+3 / D+6, injeta `{{preview_url}}` e copy do Agente de Copy, grava cada toque em `outreach_touches` com dia da semana e hora.
- [ ] Classificação de resposta/bounce no IMAP: `replied`, `bounced_hard`, `bounced_soft`, `out_of_office`. Auto-resposta **não** pausa a cadência nem conta como resposta.
- [ ] Regras de evento:
  - `replied` → pausa a cadência, `POST /negocios/:id/etapa` para `RESPONDEU`.
  - `bounced_hard` → valida WhatsApp imediatamente.
  - Sem resposta após F2 (D+9) → valida WhatsApp.
- [ ] Resposta: ao detectar `replied`, pausa a cadência, move para `RESPONDEU`, gera rascunho de resposta com o Agente de Copy e solicita aprovação; a IA nativa do Faro fica em modo rascunho (D35) e a resposta sai em até 4 h úteis (D36).
- [ ] Escalada para WhatsApp: validação Baileys, copy contextualizada (sem repetir o e-mail), enfileirar por `POST /api/v1/conversas/enviar` e confiar nas travas do Faro.
- [ ] Fila Instagram: `subestado=fila_instagram`, copy e print prontos; DMs saem da **conta dedicada** (D38).
- [ ] Supressão: opt-out grava hash, apaga o contato e bloqueia todos os canais, permanentemente.
- [ ] Retenção: contato sem resposta há 90 dias é anonimizado (nome/e-mail/telefone), mantendo o histórico agregado.
- [ ] Pós-venda: webhook aprovado → link Tally.so + `Cliente` no Faro; site publicado em **projeto Cloudflare Pages próprio do cliente** (D26), com domínio próprio ou subdomínio `<nome-empresa>.sitos.digital`; monitoramento no `Site` do Faro.
- [ ] Painel: custo por lead/canal (`/custos`) e taxa de resposta por célula (alimenta o Thompson).

## Fora de escopo

Cobrança recorrente, suporte, gestão de contrato.

## Critério de pronto

1. Um lead percorre D0 → F1 → F2 com 3 linhas em `outreach_touches` e horários corretos.
2. Resposta detectada pausa a cadência em < 1 min e move o negócio para `RESPONDEU`.
3. Hard bounce dispara validação de WhatsApp sem esperar D+9.
4. D+9 sem resposta gera WhatsApp com texto diferente do e-mail, dentro da janela.
5. WhatsApp inválido cai na Fila Instagram com copy e print.
6. Opt-out em qualquer canal bloqueia todos os envios seguintes (comprovado por envio que não sai).
7. Pagamento aprovado envia o Tally.so e cria o `Cliente`; recusado não envia nada.
8. Teto diário por caixa nunca é excedido com fila cheia.
9. Nenhum texto sai sem passar por `POST /api/v1/lista-negra/checar`.
10. Com data forçada, um contato sem resposta há 90 dias é anonimizado; o opt-out continua bloqueando.
11. Prévia sem `APROVADA` não recebe D0 nas 20 primeiras; a 21ª em diante segue automática após auditoria.
12. Com 120 leads/semana e 3 caixas, nenhuma caixa passa de 24 envios/dia.

## Notas

- Q11 resolvida: motor próprio. Sellbird fica fora do caminho crítico; se voltar algum dia, lembrar que ele só emite 4 eventos (sem `sent`/`opened`/`bounced`).
- Idempotência por `message_id` + tipo: ordem de evento não é garantida.
- Não escale lead cujo F2 ainda não foi entregue.
