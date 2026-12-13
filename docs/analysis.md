# Análise crítica do plano

Leitura de `planning.md` + `roadmap.md` confrontada com o código real do **Faro** (`docs/faro.md`) e do **Sellbird**. O desenho geral se sustenta; o que muda é o tamanho do trabalho: o sidecar é menor do que o roadmap sugere, e a integração de e-mail foi desenhada contra uma API que não existe.

## O que está sólido

- Faro (painel/API) × sidecar (trabalho pesado) é a divisão certa para 6 vCPU: uma geração de site não derruba o CRM.
- Postgres compartilhado resolve a concorrência que o SQLite criaria — e o Faro já suporta Postgres por `DATABASE_URL`.
- A escada e-mail → WhatsApp → Instagram assistido respeita o custo crescente de cada canal.
- Triagem antes de gastar (hard-stop, score, Apollo condicional, SMTP antes da prévia) protege cotas e reputação.
- Fallback de monograma está previsto desde o início — é o que salva a maioria dos leads.

## O Faro já faz metade do roadmap

Coleta no Maps com quatro fontes, filtro `semSite`, prévia publicada no Cloudflare, expiração em 30 dias, tracking de visita/clique/rolagem, WhatsApp com travas, lista negra, skills, checkout e monitoramento de sites dos clientes **já existem e são chamados por API**. Detalhe por rota em `docs/faro.md`.

Consequência prática: as Fases 1 e 2 do roadmap encolhem. Não se cria endpoint de publicação, projeto Cloudflare por lead, sistema de tracking, nem serviço de uptime para clientes.

## Inconsistências a resolver

> As inconsistências abaixo são o registro da revisão que originou as decisões
> D14/D42 e as fases atuais. O `planning.md` já foi alinhado ao motor SMTP/IMAP
> próprio; a tabela fica como histórico do que foi corrigido.

| # | Onde | Problema | Correção |
| :--- | :--- | :--- | :--- |
| 1 | `planning.md` Fase 3 | Espera webhooks `email.sent`, `email.opened`, `email.bounced` do Sellbird | O fork `vektor-sellbird` (patch `0001-eventos-email`) acrescenta `email.sent` e `email.bounced`; `email.opened` segue fora de propósito (D41). O caminho da v1 é o motor SMTP/IMAP do sidecar (D14). |
| 2 | `planning.md` §1 | Trata Sellbird como serviço neutro de SMTP | É app dirigido por agente, exige assinatura Claude/Codex (`brain.provider`) e dashboard em `127.0.0.1:5555`, sem API pública de envio |
| 3 | `roadmap.md` Fase 4 | Sincroniza skills por `PUT` | O Faro só tem `POST /api/v1/skills`, que cria **ou atualiza** pelo `slug` |
| 4 | `roadmap.md` Fase 4 | "Publicação via Faro API" como algo a criar | Já existe: `PATCH /api/v1/previas/:id` com `{ "publicar": true }` |
| 5 | `planning.md` Etapa 3 | Agente de Site "gera HTML estático autocontido" | Prévia exige `Modelo` + `valores`; o HTML precisa nascer como template com `{{marcações}}` (ou um modelo por lead) |
| 6 | `planning.md` Fase 2 | Cria etapa `aguardando_instagram` | `etapa` é validada por `ehEtapa()` com 6 valores fixos; usar `subestado` no sidecar |
| 7 | `planning.md` §1 | Uptime Kuma para monitorar sites dos clientes | O Faro tem `Site`/`SiteChecagem`/`SiteIncidente`; Kuma fica só para serviços internos, se ficar |
| 8 | `roadmap.md` §1 | Rede `sitos_net` num projeto `vektor` | Padronizar `vektor_net` |
| 9 | `roadmap.md` Fase 1 | Compose próprio com `postgres` 512M, mas Faro já tem compose + PM2 | Decidir um caminho de deploy só; manter o compose do Faro e estender, em vez de duplicar |
| 10 | `planning.md` §1 | Assume Docker para o Faro | O repo roda PM2 em produção (`ecosystem.config.cjs`, `GOOGLE_MAPS_HEADLESS=1`); Docker é alternativa |
| 11 | `roadmap.md` Fase 1 | `.env.example` consolidado | O Faro gera `.env` pelo `npm run setup` e guarda chaves cifradas no banco; centralizar tudo no `.env` conflita com o painel |
| 12 | `planning.md` Etapa 5 | "Cadastro automático no Uptime Kuma" | Kuma não tem REST estável; o próprio Faro monitora e mostra a ficha do cliente |

## Restrições físicas

**Vazão de e-mail.** Cada lead recebe 3 toques em 9 dias → em regime, envios diários ≈ 3× a entrada. No piloto (120/semana ≈ 17/dia) são **~17 envios por caixa/dia** — faixa segura. No teto de 300/semana seriam ~900 envios/semana: **43/caixa/dia** enviando 7 dias e **60/caixa/dia** em dias úteis, que é zona de risco. Uma caixa aquecida sustenta 25–35/dia com folga. Portanto 300/semana só depois da 4ª caixa e de ~6 semanas de aquecimento.

**Rampa realista:** semanas 1–2 a 10–15/caixa/dia, 3–4 a 20–25, 5–6 a 30–35. O volume-alvo é atingido no segundo mês, não na primeira semana.

**Prévias ativas.** 17 leads/dia × 30 dias = **~510 prévias simultâneas** no projeto único `faro-previas`. Isso deixa de ser problema de conta — mas o limite de **deployments/mês** do Pages (o Free tem cota baixa; ~510/mês já é bem acima do comum) precisa ser confirmado; se estourar, plano pago ou R2 + Worker.

**Sites pagos em projeto próprio.** Domínio customizado no Pages aponta para a raiz do projeto, então cada cliente pagante exige um projeto. Isso cria outro teto: **projetos por conta** (~500). A R$ 600 por site, são R$ 300 mil antes de precisar de uma segunda conta Cloudflare — folgado, mas agora é um número conhecido.

**Margem.** Ticket único de R$ 600 com LLM de ~R$ 0,10/lead: a 516 leads/mês o custo de LLM é **R$ 52–77**, com folga no teto de R$ 150 (D32). A 1% de conversão são ~5 sites (R$ 3.000/mês); 2% são 10. O risco não é o custo variável, é o **custo perpétuo** do pagamento único: cada cliente vendido vira hospedagem e suporte para sempre, sem receita nova.

**Tamanho da célula.** Campo Mourão tem ~95 mil habitantes e uma estimativa de ordem de grandeza de **250–350 estabelecimentos de beleza**, menos depois do score e do hard-stop. A 17 leads/dia, a célula dura **2–3 semanas** e então entra em quarentena de 90 dias. É por isso que o piloto é de 120/semana: 300/semana esgotaria a célula em dias. Confirmar o número com uma coleta real antes de calibrar a rampa.

**RAM.** Next.js + Postgres (adapter pg) + sidecar + Chromium + Baileys + Beszel cabe em **8 GB** com limites explícitos e um único Chromium; **6 GB é arriscado** com o sidecar também usando Playwright. A VPS de referência tem **12 GB**, o que deixa folga para build e concorrência; o pico real é a auditoria visual.

**Custo de LLM.** Com o roteamento do Zen (`docs/models.md`), o lead custa **R$ 0,07–0,15**; a 25 leads/dia são **R$ 55–110/mês**. O teto de R$ 2,00 por lead só seria atingido com modelo premium (Claude, GPT 6 Astra, Gemini 4), então o risco real não é volume: é **deriva de modelo** — alguém trocar o padrão por um caro e ninguém perceber. Por isso o ID fica em `models.ts`, o custo por chamada é gravado e a soma por lead é conferida. O Go não é alternativa de produção: é assinatura de modelos de código, sem visão garantida, com tráfego monitorado — e modelos gratuitos só rodam dentro do OpenCode, não em cliente externo.

## Riscos

| Risco | Impacto | Mitigação |
| :--- | :--- | :--- |
| **AGPL do Faro** | Baixo no uso interno; obrigação só se o painel for aberto a terceiros | Manter patches no fork, não relicenciar, não expor o painel a usuários externos |
| Dependência de assinatura de terceiro | Custo fixo e lock-in de agente | Evitada: motor SMTP/IMAP próprio (D14) |
| Ban do número no Baileys | Perda do canal 2 no meio da cadência | Número dedicado, rampa, travas do Faro (D10) |
| Reputação de domínio | Todo o canal 1 morre | SMTP antes do envio, aquecimento, teto de vazão, monitorar bounce |
| LGPD em contatos e imagens | Exposição jurídica | Base legal B2B, aviso, opt-out em 1 clique, retenção de 90 dias e **nenhuma foto de pessoa publicada** (D34) |
| Prévia viva no Cloudflare após 30 dias | Concorrência no Google e passivo com o lead | Job do sidecar chama `PATCH /previas/:id` com `publicar:false` (D18) |
| Drift do upstream Faro | Patches quebram a cada release | Fork pinado; atualizar em janela própria, com testes |
| Scraping (Maps/Instagram) | Coleta quebra em silêncio | Fallback Places/Serper/OSM que o rastro já oferece; alerta no Telegram |
| Custo de LLM | Margem negativa por lead | Roteamento barato em `docs/models.md` (~R$ 0,10/lead), IDs centralizados, teto de R$ 2,00 por lead e registro de custo por chamada |
| **Dependência de LLM** | Funil para com containers verdes | Circuit breaker + 14 alertas em `docs/alerts.md`; sonda sintética de 5 min; `401/403` interrompe tudo na hora |
| **Pagamento único + hospedagem eterna** | Custo crescente sem receita nova | Limitar clientes por projeto Cloudflare; monitoramento já é do Faro; revisar preço a cada 20 clientes |
| **Limite de domínios/deployments no Cloudflare** | Trava a entrega em escala | Verificar cotas antes do piloto; plano pago ou R2 + Worker como saída |
| **Entrega na Hostinger** | Caixa nova com reputação fraca | Domínio separado, SPF/DKIM/DMARC, rampa de 6 semanas, bounce sob alerta |
| **Uso de dados de terceiros (Instagram, Apollo, SERP)** | Bloqueio de conta e coleta frágil | Preferir Places/Serper (APIs oficiais); Instagram só perfil público e com parcimônia; Apollo dentro da cota |

## Lacunas de especificação

1. **Fórmula do score** — definida em `docs/score.md`; falta validar contra 10 leads reais.
2. **Contrato de nicho** — nenhum contrato existe ainda; `estetica.json` é o primeiro e vira referência.
3. **Regras de copy** — AIDA está nomeado, faltam limites de tamanho, promessas permitidas e o que dizer a quem já recebeu e-mail.
4. **Critério de aprovação da auditoria visual** — o que reprova, e quantas tentativas antes de desistir.
5. **`subestado` do lead** — nome e valores (ex.: `cadencia_email`, `validando_whatsapp`, `fila_instagram`).
6. **Testes** — nenhum caminho para workers que dependem de Places, SERP, SMTP, LLM e Cloudflare.
7. **Métricas de funil** — resposta por célula/canal/variação, desde o primeiro lead; sem isso o Thompson não aprende.
8. **SLA por lead** — definido em 4 h úteis para resposta (D36); falta medir a aderência nas duas primeiras semanas.
9. **Célula do piloto** — definida (`estetica × campo-mourao-pr`); falta validar o tamanho real do pool com uma coleta.
10. **Operação em inglês** — o preço de US$ 350 pressupõe copy, contrato e fuso em inglês; o pipeline atual é pt-BR.
11. **Limites do Cloudflare Pages** — deployments/mês para prévias e projetos por conta para sites pagos.
12. **Limites da Hostinger** — envios/dia por caixa, IMAP e requisitos de SPF/DKIM/DMARC do plano contratado.
13. **Reputação do domínio de link** — `sitos.digital` é novo; link de prévia em domínio sem histórico pode pesar na entrega. Avaliar subdomínio do domínio de envio antes do piloto.

## Sequência recomendada

1. Fazer o fork pinado do Faro e subir com Postgres, medindo a RAM em repouso.
2. Implementar a expiração real no Cloudflare (D18) — sem isso, prévia viva depois do prazo.
3. Escrever `expansion` + `enrichment` com **10 leads de uma célula única**, ponta a ponta, antes de tocar em cadência.
4. Medir o custo real de LLM por lead nos 10 primeiros e comparar com os R$ 0,15 estimados.
