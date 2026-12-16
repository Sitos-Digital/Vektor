# Arquitetura e Plano de Integração — Motor de Prospecção vektor (Core Faro + Stack Especializada)

**Versão:** 3.0 (Topologia Híbrida sobre Faro)  
**Infraestrutura Alvo:** VPS Contabo (Rocky Linux 10, 6 vCPU, 12 GB RAM, 200 GB NVMe) + Cloudflare Edge  
**Núcleo Operacional:** `joaovitormarquesdev/faro` (Next.js 16, Prisma/PostgreSQL, API `/api/v1`, Baileys WhatsApp, Cloudflare Pages, Mercado Pago, Skills `SKILL.md`)

---

> Contexto operacional para agentes em [`AGENTS.md`](./AGENTS.md); riscos e inconsistências em [`docs/analysis.md`](./docs/analysis.md). Onde este documento divergir do código real do Faro, vale [`docs/faro.md`](./docs/faro.md); onde divergir de uma decisão, vale [`docs/decisions.md`](./docs/decisions.md) — em especial o e-mail, que deixou de ser Sellbird (D14).

## 1. Visão Geral da Arquitetura

Esta arquitetura utiliza o **Faro** como painel único de operação, CRM/esteira, gerenciador de skills (`SKILL.md`), gateway de WhatsApp (`Baileys`), publicador de prévias no **Cloudflare Pages** e checkout via **Mercado Pago**, enquanto delega as tarefas especializadas para serviços leves em Docker Compose:

| Camada / Serviço | Tecnologia | Responsabilidade Principal |
| :--- | :--- | :--- |
| **Core & Painel** | **Faro** (`Next.js 16` + `Prisma`) | CRM/Esteira, API REST `/api/v1`, catálogo de `SKILL.md`, WhatsApp (`Baileys`), rastreamento de cliques/scroll nas prévias, checkout Mercado Pago, fila assistida do Instagram e custos de tokens. |
| **Banco de Dados** | **PostgreSQL 16** (Docker) | Persistência compartilhada entre o Faro e o Sidecar Orquestrador sem contenção de escrita (`SQLITE_BUSY`), armazenando leads, células *Thompson sampling*, `lead_media`, `outreach_touches` e supressão. |
| **Sidecar Orquestrador** | **Node.js / TypeScript** (Worker) | Executa o *Thompson sampling*, enriquecimento via **OpenSERP** + **Apollo Grátis**, sonda SMTP via micro-proxy, extração/classificação de mídia (5 classes) + vetorização SVG, invocação dos agentes de **Site** e **Copy**, e máquina de transição `E-mail -> WhatsApp -> Instagram`. |
| **Motor de E-mail** | **SMTP/IMAP no sidecar** (v1); **Sellbird** em fork separado, fora do caminho crítico | Aquecimento das 3 caixas em domínio dedicado, rotação (*sticky sender*), cadência `D0 / D+3 / D+6`, leitura IMAP de respostas/bounces e `List-Unsubscribe` (D14/D42). |
| **Agentes de IA** | **Agente de Site** + **Agente de Copy** | Executam orientados pelos `SKILL.md` armazenados no Faro, consumindo contexto de nicho (ex.: CRO para dentistas), região, assets SVG/fotos e histórico de tentativas. |
| **Edge & Pós-Venda** | **Cloudflare Pages** + **Tally.so** | Hospedagem isolada das prévias (`noindex`, expiração em 30 dias, beacon anti-bot) e formulário de onboarding pós-pagamento Mercado Pago. |
| **Observabilidade** | **Beszel** + **Uptime Kuma** | **Beszel:** CPU, RAM, NVMe e containers Docker da VPS. **Uptime Kuma:** disponibilidade dos serviços internos e *status pages* dos sites dos clientes. |

---

## 2. Fluxo Completo do Workflow (Ponta a Ponta)

### Diagrama de Fluxo Operacional

```mermaid
flowchart TD
    subgraph S1 [1. Expansão & Coleta]
        TS[Sidecar: Thompson Sampling\nVerifica fila < 5-7 dias] --> COL[Faro Rastro / Places API\nColeta Nicho x Região]
        COL --> DEDUP[Deduplicação & Checagem Supressão SHA-256]
    end

    subgraph S2 [2. Enriquecimento, Score & Validação]
        DEDUP --> OSERP[Sidecar: OpenSERP + Reviews + Dados Nicho\nHard-stop se site ativo / Bônus só MX]
        OSERP --> SCORE{Score >= 60?}
        SCORE -- Não --> DESC[Descarta / Quarentena]
        SCORE -- Sim --> APOLLO[Apollo Grátis Condicional\nApenas se faltar e-mail]
        APOLLO --> SMTP[Sonda SMTP via Micro-Proxy IP Limpo]
    end

    subgraph S3 [3. Mídia, SVG & Agente de Site]
        SMTP -- E-mail Válido --> IMG[Extrai Imagens Places + Instagram\nClassifica 5 categorias via Vision LLM]
        IMG --> SVG{logo ou simbolo?}
        SVG -- Sim --> VEC[Remove Fundo + Vetoriza SVG + SVGO]
        SVG -- Não --> MONO[Fallback Tipográfico / Monograma]
        VEC & MONO --> AGSITE[Agente de Geração de Site\nLê SKILL.md + Contrato Nicho + Região]
        AGSITE --> AUDIT[Auditoria Visual Playwright + Vision LLM\n1 instância Chromium por vez]
        AUDIT --> CFPAGES[Faro API: Publica Prévia Cloudflare Pages\nExpira 30d + Rastreio Cliques/Scroll]
    end

    subgraph S4 [4. Agente de Copy & Cadência Escalada]
        CFPAGES --> AGCOPY1[Agente de Copy: Ciclo E-mail\nLê SKILL.md + Nicho + Região + D0/F1/F2]
        AGCOPY1 --> SELL[Sidecar SMTP/IMAP: Envia D0, D+3, D+6\n3 Caixas Aquecidas]
        SELL -- Respondeu --> CONV
        SELL -- Sem resposta D+9 ou Hard Bounce --> WAVAL[Faro Baileys: Valida WhatsApp sob demanda]
        WAVAL -- Inválido --> IGQ
        WAVAL -- Válido --> AGCOPY2[Agente de Copy: Ciclo WhatsApp\nContexto + Histórico E-mail]
        AGCOPY2 --> WAFARO[Faro Baileys: Envia WhatsApp com Travas]
        WAFARO -- Respondeu --> CONV
        WAFARO -- Sem resposta --> IGQ[Fila Assistida Instagram no Faro\nAgente Copy gera texto + Print + Link]
    end

    subgraph S5 [5. Conversão, Pós-Venda & Monitoramento]
        CONV[Lead Respondeu / Interessado] --> MP[Faro Checkout Mercado Pago / Pix]
        MP -- Webhook Pago --> TALLY[Envia Link Tally.so Onboarding\nColeta dados finais ex: CRO]
        TALLY --> ENTREGA[Publicação Definitiva & Ficha Cliente no Faro]
        ENTREGA --> KUMA[Uptime Kuma: Adiciona na Status Page\n& Monitora Uptime]
    end

    BESZEL[Beszel: Hardware VPS & Containers] -.-> TG((Alertas Telegram))
    KUMA -.-> TG

```

---

## 3. Detalhamento das Etapas e Regras de Negócio

### Etapa 1 — Expansão Inteligente (`Thompson Sampling`) e Coleta

1. **Gatilho de fila:** O Sidecar verifica diariamente se o estoque de leads prontos para disparo cobre menos de **5 a 7 dias** de cadência.
2. **Seleção probabilística:** O algoritmo de *Thompson sampling* escolhe a próxima célula (`nicho × região`) ponderando taxa histórica de resposta positiva e conversão, respeitando **quarentena de 90 dias** para células já esgotadas.
3. **Coleta:** Dispara a coleta via API do **Faro Rastro** (`POST /api/v1/rastro`) ou Google Places, registrando os candidatos no PostgreSQL com deduplicação por `place_id`, CNPJ e telefone/domínio normalizados.

### Etapa 2 — Enriquecimento, Score e Validação de Contato

1. **OpenSERP & Regra de Site Próprio:**
* Consulta o OpenSERP para verificar presença digital real.
* **Hard-stop:** Se o negócio já possui website próprio ativo e funcional, é descartado imediatamente.
* **Bônus:** Se possui domínio próprio configurado apenas com registros `MX` (e-mail corporativo sem site), recebe pontuação extra.


2. **Score de Qualificação (`Corte >= 60`):** Calcula pontuação combinando reviews, completude do perfil, sinais de atividade e bônus `MX`.
3. **Enriquecimento Condicional (`Apollo Grátis`):** Acionado **somente** para leads com `score >= 60` que ainda não possuem e-mail identificado (preservando a cota gratuita de 75 créditos/mês).
4. **Validação SMTP:** Sonda o servidor de destino através de um micro-proxy externo com IP limpo para evitar *hard bounces* antes de gerar qualquer prévia.

### Etapa 3 — Pipeline de Mídia, Vetorização SVG e Agente de Site

1. **Coleta e Classificação Visual:** Baixa imagens do Google Places e do perfil público do Instagram do lead, classificando cada arquivo via Vision LLM em exatamente 5 categorias:
* `logo` | `simbolo` | `pessoas` | `local` | `produto_ou_servico`


2. **Vetorização Condicional:**
* Apenas imagens classificadas como `logo` ou `simbolo` passam por remoção de fundo, vetorização (`vtracer`/`potrace`) e otimização via `svgo`.
* Se não houver `logo` ou `simbolo` com confiança suficiente, o layout usa **fallback tipográfico / monograma**.


3. **Agente de Geração de Site (`SKILL.md`):**
* Lê as skills `ui-craft` (tema, anti-slop, acessibilidade, responsividade e `references/ux-checklist.md`) e `lp-aida-high-conversion` (estrutura, copy, prova social e conversão), junto com os SVGs e as fotos aprovadas (`pessoas`, `local`, `produto_ou_servico`).
* Gera um HTML estático autocontido.


4. **Auditoria Visual e Publicação:**
* Uma fila única de **Playwright** (limitada a 1 instância Chromium na VPS) renderiza o HTML, captura screenshots desktop/mobile e submete a um Vision LLM para detectar quebras de layout ou textos cortados.
* Aprovado, o Sidecar envia o HTML ao Faro para publicação automática no **Cloudflare Pages** (com expiração em 30 dias, `X-Robots-Tag: noindex` e rastreamento nativo de visitas, tempo na página e mapa de calor de cliques).



### Etapa 4 — Agente de Copy e Cadência Multicanal Escalada

1. **Agente de Copy (`SKILL.md`):**
* Lê a skill `vektor-copy-multicanal` no Faro, o contexto do lead (nicho, região, dores visíveis/invisíveis, nota no Maps), o link da prévia e o **histórico completo de tentativas**.
* Respeita obrigatoriamente a **Lista Negra** configurada no Faro.


2. **Canal 1 — E-mail via motor SMTP/IMAP do sidecar (`D0`, `D+3`, `D+6`):**
* O sidecar renderiza as 3 variações de copy (`D0`, `F1`, `F2`) e envia pelo motor próprio, com *sticky sender* entre 3 caixas aquecidas e teto diário.
* A leitura IMAP trata respostas e bounces e grava cada evento em `outreach_touches`; não há rastreamento de abertura (D41). O **Sellbird** fica em fork separado e fora do caminho crítico (D14/D42).


3. **Canal 2 — Escalada para WhatsApp no Faro (`D+9` ou `Hard Bounce`):**
* Se o lead não responder até o **D+9** (ou sofrer *hard bounce* imediato no e-mail), o Sidecar aciona o serviço **Baileys** do Faro para validar se o telefone possui WhatsApp ativo.
* O **Agente de Copy** gera a abordagem de WhatsApp adaptada ao histórico (ex.: mencionando que enviou o estudo/prévia por e-mail dias antes, sem repetir o mesmo texto) e enfileira no Faro respeitando horário comercial e limites diários.


4. **Canal 3 — Fila Assistida do Instagram:**
* Se o WhatsApp não existir ou não houver resposta após o ciclo de follow-up, o lead entra na **Fila Assistida do Instagram** no painel do Faro, exibindo: perfil IG, texto personalizado gerado pelo Agente de Copy, print da prévia e botão de confirmação manual de envio.



### Etapa 5 — Conversão, Pós-Venda e Observabilidade

1. **Checkout e Onboarding:** Ao demonstrar interesse, o operador ou agente gera o link de pagamento no **Mercado Pago / Pix** pelo Faro. Confirmado o pagamento via webhook, o sistema dispara o link do **Tally.so** para coleta dos dados finais do cliente (ex.: confirmação de CRO, fotos extras, domínio).
2. **Status Page e Uptime:** Após a entrega do site definitivo, o Sidecar cadastra a URL automaticamente no **Uptime Kuma** para monitoramento contínuo e exibição na *Status Page* de clientes.
3. **Telemetria de Hardware:** O **Beszel** monitora CPU, RAM, disco NVMe e cada container Docker da VPS Contabo, enviando alertas críticos via Telegram.

---

## 4. Plano de Implementação e Passos da Integração

### Fase 1 — Infraestrutura Base e Banco Compartilhado (VPS Contabo)

1. **Provisionar a rede Docker e volumes NVMe:**
* Criar diretório `/opt/vektor` com volumes persistentes para `postgres_data`, `faro_dados`, `sellbird_data`, `beszel_data` e `uptime_kuma_data`.


2. **Subir o PostgreSQL 16 como banco único:**
* Configurar o `DATABASE_URL` do Faro (`postgresql://vektor:senha@postgres:5432/faro`) para permitir acesso concorrente seguro entre o Next.js do Faro e o Sidecar Orquestrador.


3. **Subir o Faro e seus serviços nativos (`rastro` e `whatsapp`):**
* Clonar `joaovitormarquesdev/faro`, configurar `.env` com `APP_SECRET`, credenciais do **Cloudflare Pages**, **Mercado Pago** e **OpenRouter/LLMs**.
* Definir `RASTRO_LIMITE_HORA` conservador e trava de concorrência para o Chromium.


4. **Subir Beszel e Uptime Kuma:**
* Configurar **Beszel Hub + Agent** montando `/var/run/docker.sock` (somente leitura) para acompanhar RAM/CPU de cada container e configurar alertas no Telegram quando a RAM total ultrapassar 80%.
* Configurar **Uptime Kuma** para checar `/api/v1` do Faro, o sidecar e o micro-proxy SMTP, se for mantido; o monitoramento dos sites dos clientes é o `Site` do Faro.



### Fase 2 — Extensões no Banco (`schema.prisma`) e API do Faro

Adicionar no `prisma/schema.base.prisma` do Faro (e rodar `npm run db`) as estruturas necessárias para o fluxo estendido:

1. **`thompson_cells`:** `id`, `nicho`, `regiao`, `alpha`, `beta`, `quarentena_ate`, `ultima_coleta`.
2. **`lead_media`:** `id`, `negocio_id`, `origem` (`places` | `instagram`), `categoria` (`logo` | `simbolo` | `pessoas` | `local` | `produto_ou_servico`), `url_original`, `svg_otimizado`, `aprovado`.
3. **`outreach_touches`:** `id`, `negocio_id`, `canal` (`email` | `whatsapp` | `instagram`), `tentativa_tipo` (`D0` | `F1` | `F2` | `MANUAL`), `enviado_em`, `dia_semana_envio`, `hora_envio`, `respondeu_em`, `dia_semana_resposta`, `hora_resposta`, `status` (`enviado` | `abriu` | `clicou` | `respondeu` | `bounce`).
4. **`suppression_hashes`:** `hash_sha256` (e-mail/telefone/domínio em opt-out permanente).
5. **View/Filtro no Painel do Faro:** Criar a aba **Fila Instagram** filtrando negócios no estágio `aguardando_instagram` com botão de copiar copy + baixar print + marcar como enviado.

### Fase 3 — Motor de e-mail próprio (SMTP/IMAP)

1. **Configurar DNS e Caixas:** Apontar SPF, DKIM e DMARC para as 3 caixas dedicadas de prospecção em domínio separado (D30) e iniciar a curva de aquecimento.
2. **Implementar `sidecar/src/mail/smtp-imap.ts`:** envio `D0`/`F1`/`F2`, *sticky sender*, teto diário por caixa, leitura IMAP de respostas/bounces e `List-Unsubscribe`.
3. **Gravar cada evento em `outreach_touches`** com canal, tentativa, dia da semana e hora.
4. **Reagir:** resposta pausa a cadência e move o negócio para **Respondeu** (`PATCH /api/v1/negocios/:id`); hard bounce ou ausência de resposta após `F2` (`D+9`) dispara a escalada para WhatsApp no Faro.
5. **Sellbird:** fica no fork `vektor-sellbird`, fora do compose da v1; não é dependência de deploy (D14/D42).





### Fase 4 — Cadastro das Skills (`SKILL.md`) e Agentes Especializados

1. **Cadastrar as 2 Skills no Faro (`/api/v1/skills`):**
* **`ui-craft` + `lp-aida-high-conversion`:** Definem tema visual, anti-slop, componentes/estados, acessibilidade, responsividade e `ux-checklist`, além da estrutura AIDA, copy, prova social e conversão; o prompt proíbe inventar depoimentos/dados, usar fotos de pessoas e reutiliza SVGs (`logo`/`simbolo`) ou monograma.
* **`vektor-copy-multicanal`:** Define estrutura AIDA (dor visível/invisível -> prova/prévia -> CTA de baixo atrito), regras específicas por canal (`E-mail D0/F1/F2`, `WhatsApp D+9`, `Instagram DM`) e consulta obrigatória ao histórico de tentativas anteriores.


2. **Configurar o Sidecar Orquestrador:**
* Implementar os workers de fila (usando PostgreSQL `FOR UPDATE SKIP LOCKED` ou Redis leve) para rodar:
1. `worker-expansao-coleta`
2. `worker-enriquecimento-smtp`
3. `worker-midia-svg`
4. `worker-geracao-auditoria-site` (com semáforo compartilhado de Chromium com o `servicos/rastro` do Faro)
5. `worker-cadencia-escalada`





### Fase 5 — Validação Ponta a Ponta (Checklist de Go-Live)

* [ ] **Teste de Concorrência de RAM:** Rodar simultaneamente uma busca no Rastro + auditoria Playwright e confirmar no **Beszel** que a RAM total da VPS permanece abaixo de 3,5 GB.
* [ ] **Teste de Contrato de Nicho:** Simular um lead de odontologia com e sem logo vetorial e verificar se o HTML gerado aplica o campo CRO e o fallback de monograma corretamente.
* [ ] **Teste de Rastreamento:** Abrir a prévia publicada no Cloudflare Pages em aba anônima e confirmar o registro de visita/clique no painel do Faro.
* [ ] **Teste de Escalada `D+9`:** Simular um *hard bounce* no motor SMTP/IMAP do sidecar e validar se ele aciona a validação Baileys no Faro, gera a copy contextualizada pelo Agente de Copy e agenda o disparo de WhatsApp.
* [ ] **Teste de Conversão:** Simular webhook de pagamento aprovado do Mercado Pago no Faro e verificar o disparo do link do **Tally.so** e o cadastro do monitor no **Uptime Kuma**.
