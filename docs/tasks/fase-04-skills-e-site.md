# Fase 4 — Skills, Agente de Site e auditoria visual

**Objetivo:** gerar uma prévia que pareça feita para aquele negócio, auditá-la e publicá-la — respeitando o formato `Modelo` + `valores` do Faro e o Chromium único.

**Depende de:** Fases 2 e 3; Q3 e Q6 decididas (job no sidecar, advisory lock no Postgres).

> **Estado:** implementação inicial em `sidecar/src/workers/site-builder.ts`,
> `sidecar/src/lib/audit.ts`, `skills/ui-craft/` (incluindo `references/ux-checklist.md`),
> `skills/lp-aida-high-conversion/` e no lock compartilhado. Playwright/Faro/Cloudflare ainda não foram homologados.

## Entregáveis

- [ ] `skills/ui-craft/` (tema, anti-slop, componentes, acessibilidade, responsividade e `references/ux-checklist.md`) e `skills/lp-aida-high-conversion/` (AIDA, copy, prova social e conversão) como únicas skills de geração do site; o prompt mantém as regras de não inventar dados, não usar fotos de pessoas e usar SVG ou monograma.
- [ ] Auditoria da prévia gerada com Playwright MCP + `references/ux-checklist.md`.
- [ ] `skills/vektor-copy-multicanal/SKILL.md`: AIDA (dor → prova/prévia → CTA), regras por canal, limites de tamanho, consulta obrigatória a `outreach_touches`, lista negra.
- [ ] Sync idempotente via `POST /api/v1/skills` no startup.
- [ ] `sidecar/src/lib/chromium-lock.ts`: **advisory lock do Postgres** (`pg_try_advisory_lock`), com timeout, tentativa com espera e liberação explícita — e o **patch correspondente em `servicos/rastro`** para que o rastro adquira a mesma chave (D37).
- [ ] `workers/site-builder.ts`: contexto (contrato + mídia + SVG/monograma) → `Modelo` **por nicho** (`POST /api/v1/modelos`, reutilizado entre leads) + `valores` → `POST /api/v1/previas` → auditoria → `PATCH /api/v1/previas/:id` com `{ publicar: true }`. Geração com **DeepSeek V4.1 Flash** (fallback GLM 5.3 Flash); auditoria com **GPT 6 Luna** (fallback Gemini 3.5 Flash Lite).
- [ ] Controle de custo: acumulado de LLM por lead; ao passar de **R$ 2,00**, aborta geração/auditoria e registra o motivo (D21).
- [ ] Auditoria visual: screenshots desktop/mobile, reprovação por Vision com lista de defeitos, no máximo 2 tentativas antes de reenfileirar.
- [ ] Critérios de reprovação escritos (texto cortado, contraste, overflow, imagem quebrada, sobreposição).

## Fora de escopo

E-mail, WhatsApp, Instagram, checkout.

## Critério de pronto

1. Lead de estética com procedimentos informados gera prévia com eles; sem o dado, a seção some — nada é inventado. O contrato de odontologia mantém o teste de CRO como segundo caso.
2. Sem logo, o monograma usa as iniciais corretas, sem placeholder quebrado.
3. HTML sabotado (overflow, texto cortado) é reprovado; o aprovado passa.
4. Duas construções simultâneas não rodam Chromium em paralelo; o log do lock prova a serialização.
5. Prévia publicada responde em < 2 s, responsiva em 375 px e 1440 px, sem request externo não permitido.
6. `EventoPrevia` registra abertura e clique na prévia de teste.
7. Beszel mostra pico abaixo de 3,5 GB durante a auditoria.
8. Skills alteradas no repo chegam ao Faro após restart, sem duplicar registros.
9. Um lead que estoura R$ 2,00 de LLM para a geração com motivo registrado, sem publicar.
10. Dois leads do mesmo nicho reutilizam o mesmo `Modelo` (contagem de modelos criados prova).
11. O custo real por lead fica na faixa de R$ 0,07–0,15 e aparece no log por chamada (provedor, modelo, tokens).

## Notas

- D20: modelo por nicho. O primeiro é `estetica` (piloto); `odontologia` vem em seguida como segundo contrato. Modelo novo só quando o contrato exigir seção diferente.
- Q13 resolvida; o HTML do `Modelo` é limitado a 2 MB e precisa usar `{{marcações}}`; CSS dentro do arquivo.
- Fixe o número de tentativas de auditoria: é o maior consumidor de tokens do sistema.
- O patch do rastro (D37) garante que os dois processos usem a mesma chave; sem ele, o lock do sidecar não protege contra busca manual no painel.
