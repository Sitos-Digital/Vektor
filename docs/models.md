# Modelos de LLM (Zen, Go e OpenRouter)

Restrição do projeto: **somente** OpenCode Console/Zen, OpenCode Go e OpenRouter. Preços conferidos em `opencode.ai/docs/zen` e `/docs/console/go` (13/12/2026, USD por 1M tokens; câmbio de referência R$ 5,50).

## Zen e Go não são a mesma coisa

| | **Console / Zen** | **Go** |
| :--- | :--- | :--- |
| Modelo de cobrança | Pay-as-you-go, por requisição | Assinatura: US$ 10/mês (Plus US$ 40) |
| Base URL | `https://opencode.ai/inference/openai/v1` | `https://opencode.ai/inference/go/v1` |
| Catálogo | Aberto + proprietário (GPT, Claude, Gemini, Qwen, DeepSeek…) | **Só modelos abertos de código** (Qwen, DeepSeek, GLM, Kimi, MiniMax…) |
| Público | Qualquer aplicação | Agentes de código; tráfego monitorado por abuso |
| Limites | Saldo | 5 h / semanal / mensal, compartilhados entre modelos |
| Visão | Sim, ampla | Sem garantia no catálogo |
| Uso no projeto | **Produção (sidecar)** | **Desenvolvimento** do próprio sidecar |

**Decisão de arquitetura (revisada em 15/12/2026):** o *brain* de produção usa **OpenRouter como provedor primário** e **Zen como primeiro fallback**. O Go é assinatura de codificação — usá-lo para classificar imagem e escrever e-mail frio fica fora do perfil de tráfego previsto e não tem visão garantida. Ele serve para construir o sidecar, não para operá-lo.

> Modelos gratuitos de chat só funcionam dentro do OpenCode ("free-tier chat models require OpenCode"). O sidecar é cliente externo: **não conte com modelo grátis**.

## Roteamento por tarefa

| Tarefa | Modelo padrão | ID | Preço in/out | Por quê |
| :--- | :--- | :--- | :--- | :--- |
| Classificar mídia (5 classes) | Qwen3.8 Omni Flash | `qwen3.8-omni-flash` | $0,113 / $0,382 | Multimodal e o mais barato com imagem; aceita imagem por URL/`data:` |
| Decisões tipadas (site ativo? logo? auditoria ok?) | Jev 1.14 | `jev-1.14` | $0,042 / free | Resposta estruturada (`noul`, `choice`, `score`), sem geração de texto |
| Gerar `Modelo` HTML/CSS | DeepSeek V4.1 Flash | `deepseek-v4.1-flash` | $0,12 / $0,48 (60% off) | Melhor custo/qualidade em código; retenção 0 dia |
| Fallback de geração | GLM 5.3 Flash | `glm-5.3-flash` | $0,15 / $0,50 | Preço estável (sem promoção), retenção 0 dia |
| Auditoria visual (screenshot → defeitos) | GPT 6 Luna | `gpt-6-luna` | $0,10 / $0,50 | Visão barata e boa em layout; retenção 30 dias |
| Fallback de auditoria | Gemini 3.5 Flash Lite | `gemini-3.5-flash-lite` | $0,30 / $2,50 | Visão forte; mais caro, usar só quando Luna falhar |
| Copy pt-BR (e-mail, WhatsApp, DM) | DeepSeek V4.1 Flash | `deepseek-v4.1-flash` | $0,12 / $0,48 | Mesmo provedor da geração; bom em português |
| Fallback de copy | Qwen3.8 Flash | `qwen3.8-flash` | $0,15 / $0,47 | Alternativa com retenção 0 dia |
| Embeddings (só se precisar) | Qwen3 Embedding 8B | `qwen3-embedding-8b` | $0,01 | Barato; não previsto no plano atual |

IDs são os do catálogo. Na API, envie o ID puro (`qwen3.8-omni-flash`); no TUI do OpenCode, o prefixo `opencode/<id>`. Chaves: `OPENCODE_API_KEY` (Zen/Go) e `OPENROUTER_API_KEY` no `.env`.

## Custo real por lead (estimativa)

| Etapa | Tokens (in/out) | Modelo | USD |
| :--- | :--- | :--- | ---: |
| Classificar 12 imagens | 13,2k / 1,2k | Qwen Omni | 0,0020 |
| Gerar 1 `Modelo` | 8k / 14k | DeepSeek Flash | 0,0077 |
| Auditar (2 tentativas) | 7,2k / 0,8k | GPT 6 Luna | 0,0011 |
| Copy (3 toques) | 9k / 1,5k | DeepSeek Flash | 0,0018 |
| **Total** | | | **≈ 0,013** |

≈ **R$ 0,07 por lead**; com retrabalho, R$ 0,10–0,15. A 120 leads/semana (~516/mês): **R$ 52–77/mês**. O teto de R$ 2,00 por lead (D21) fica como guarda-corpo, não como orçamento esperado — só um modelo premium (Claude, GPT 6 Astra, Gemini 4) chega perto dele. O teto mensal de R$ 150 (D32) só aperta quando o volume subir para 300/semana.

Some o custo de crédito: **4,6% + US$ 0,31 por compra** no Zen. Em compras pequenas e frequentes, isso pesa; compre em lotes.

## OpenRouter

Segundo provedor, com o mesmo cliente OpenAI-compatible:

- Base: `https://openrouter.ai/api/v1`; IDs no formato `provedor/modelo`.
- Usar como padrão (primeiro da cadeia) por decisão operacional de 15/12/2026; o Zen entra como fallback.
- Preço é o do provedor no momento da chamada — não fixe valores em código; registre o custo devolvido.
- Preço é o do provedor no momento da chamada; o sidecar registra `usage.cost` devolvido pelo OpenRouter (sem preços fixos em `models.ts`).

## Regras de implementação

1. Todo acesso a LLM passa por `sidecar/src/lib/llm.ts`; nenhuma chamada direta espalhada.
2. IDs de modelo vivem em `sidecar/src/lib/models.ts`, com a cadeia de fallback ao lado.
3. Cada chamada grava `provedor`, `modelo`, tokens e custo; o acumulado por lead alimenta o teto de R$ 2,00.
4. Falha de provedor tenta o próximo da cadeia **uma vez**; persistindo, o lead fica em `reavaliar` com motivo `llm_indisponivel`.
5. Decisões sim/não vão para o Jev, não para um chat: menos token, resposta tipada, custo 10–20× menor.
6. Modelo de visão só recebe imagem por URL ou `data:`; base64 cru é recusado no Omni.
7. Modelos com retenção 0 dia (GLM, Qwen, DeepSeek) têm preferência para dados de lead, por causa da LGPD.
8. Não usar os modelos gratuitos nem o Go em produção; Go é para desenvolver o projeto.

## Cadeia de fallback

```text
classificação:  openrouter (hy4 flash) → qwen3.8-omni-flash → gpt-6-luna
decisão:        openrouter (hy4 flash) → jev-1.14 → gpt-6-luna
geração:        openrouter (hy4 flash) → deepseek-v4.1-flash → glm-5.3-flash
auditoria:      openrouter (hy4 flash) → gpt-6-luna → gemini-3.5-flash-lite
copy:           openrouter (hy4 flash) → deepseek-v4.1-flash → qwen3.8-flash
```
