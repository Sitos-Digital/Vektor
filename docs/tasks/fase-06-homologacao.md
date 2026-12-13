# Fase 6 — Homologação e go-live

**Objetivo:** provar o funil ponta a ponta na VPS real, com números medidos, licença resolvida e runbook de operação.

**Depende de:** Fases 1–5; D23 (retenção e opt-out).

## Entregáveis

- [ ] Checklist de `planning.md` §5 executado e registrado, item por item.
- [ ] Deploy reproduzível em VPS limpa, cronometrado.
- [ ] Entrega do site pago validada: domínio próprio e subdomínio `<nome>.sitos.digital` respondendo com TLS, e site acessível após remover a prévia.
- [ ] Teste de restore do backup (não só o dump).
- [ ] `docs/runbook.md`: subir, parar, restaurar, rotacionar caixa, trocar número de WhatsApp, expirar prévias, responder a alerta de RAM.
- [ ] Dashboard mínimo: leads/dia, resposta por canal, prévias ativas, bounce rate, custo por lead.
- [ ] Alertas no Telegram: RAM > 80%, serviço fora do ar, falha de worker, bounce acima do limite, e os alertas de LLM A1–A3/A9 de `docs/alerts.md`.
- [ ] Conformidade registrada: patches do Faro versionados no fork, sem relicenciamento, painel não exposto a terceiros.

## Fora de escopo

Escala além da VPS atual, segundo provedor de e-mail, novos nichos.

## Critério de pronto

1. Um lead real (ou autorizado) percorre coleta → prévia publicada → D0 → resposta simulada → checkout → onboarding, sem intervenção manual além do Instagram.
2. RAM em repouso < 1,8 GB e pico < 3,5 GB, medidos no Beszel.
3. Prévia aberta em aba anônima registra abertura e clique no painel.
4. Hard bounce simulado aciona a escalada correta.
5. Clone limpo em VPS nova chega ao estado operacional em < 30 min com os comandos documentados.
6. Restore devolve banco, `outreach_touches` e sessão de WhatsApp intactos.
7. Alerta de teste chega no Telegram em < 1 min.
8. Nenhuma prévia expirada continua acessível no Cloudflare.
9. Chave de LLM inválida gera P1 imediato e pausa os workers; provedor derrubado aciona fallback e alerta em < 5 min.
10. Site pago responde no domínio próprio e no subdomínio, com TLS e **sem** `noindex`; a prévia correspondente pode ser removida sem afetar o site.
11. Resposta simulada é rascunhada, entra na fila de aprovação e, se não tratada em 4 h úteis, dispara A14.

## Notas

- Lead de teste com dados reais exige consentimento; use negócio próprio ou autorizado.
- Critério que falhar volta como tarefa da fase correspondente — não vira item aceito no runbook.
- O monitoramento de sites dos clientes é o do Faro (`Site`, `SiteChecagem`), não um Uptime Kuma paralelo.
