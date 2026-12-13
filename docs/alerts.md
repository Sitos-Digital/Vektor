# Alertas de LLM

O LLM é o único componente cuja falha para o funil inteiro sem derrubar nenhum container: o Beszel mostra tudo verde e nenhuma prévia sai. Estes alertas cobrem isso.

## Postura

- **P1 (Telegram, "olhar agora")**: nada consegue gerar. Chave inválida, saldo zerado, todos os provedores fora.
- **P2 (Telegram, "olhar hoje")**: degradação — fallback frequente, 429 repetido, latência alta, auditoria falhando.
- **P3 (Telegram, resumo diário)**: custo anômalo, lead estourando teto, modelo perto de ser descontinuado.
- Um alerta abre **um** incidente; repetição só atualiza a mesma mensagem. Resolução também notifica.

## Sinais

| ID | Sinal | Detecção | Severidade | Ação |
| :--- | :--- | :--- | :--- | :--- |
| A1 | Chave inválida / sem entitlement | Qualquer `401`/`403` | P1 | Parar todos os workers de LLM; não tentar fallback com a mesma chave |
| A2 | Saldo esgotado | `402` (OpenRouter) ou saldo Zen abaixo do limite de segurança | P1 | Pausar geração; abrir recarga |
| A3 | Provedor fora | Sonda sintética falha 2× seguidas (P2) ou 3× (P1) | P2/P1 | Abrir circuit breaker e usar fallback |
| A4 | Rate limit | > 5 `429` do mesmo provedor em 10 min | P2 | Aumentar intervalo; reduzir concorrência |
| A5 | Fallback frequente | > 20% das chamadas em 1 h caíram para o provedor seguinte | P2 | Investigar o primário (latência, erro, modelo removido) |
| A6 | Latência | p95 > 45 s na geração ou > 15 s na classificação, por 10 min | P2 | Reduzir lote; checar fila |
| A7 | Resposta inválida | > 10% das respostas falham no parse (JSON/HTML) em 1 h | P2 | Revisar prompt e `SKILL.md`; não repetir às cegas |
| A8 | Custo anômalo | Gasto diário > 2× a média dos 7 dias | P3 | Checar deriva de modelo ou lote grande |
| A9 | Teto mensal | 80% do teto (P2), 100% (P1) | P2/P1 | Aos 100%: pausar geração **e coleta**; a cadência em andamento continua |
| A10 | Lead estourou | Acumulado do lead > R$ 2,00 | P3 | Já aborta a geração (D21) |
| A11 | Fila travada | > 50 leads em `reavaliar` com motivo `llm_indisponivel` | P2 | Ver A1–A3 |
| A12 | Modelo descontinuado | ID configurado aparece na lista de deprecados | P2 (startup) | Falhar no boot, não em produção |
| A13 | Modelo fora da allowlist | ID não previsto em `models.ts` | P2 (startup) | Falhar no boot |
| A14 | Resposta sem tratamento | Lead em `RESPONDEU` há > 4 h úteis sem resposta aprovada | P2 | Responder ou delegar; a cadência está pausada e o lead esfria |

## Circuit breaker

Por provedor, estado em memória + persistência do último resultado:

1. **5 falhas consecutivas** (5xx, timeout, 429) → abre por 10 min.
2. **`401`/`403`** → abre imediatamente e **não** tenta outro modelo com a mesma chave (é problema de credencial, não de modelo).
3. **`402`** → abre até intervenção humana.
4. Meio-aberto: uma sonda real (prompt mínimo, modelo barato) antes de voltar.
5. Sucesso zera o contador.

Sem breaker, um provedor degradado consome todos os retries do lote e ainda atrasa a fila.

## Sonda sintética

A cada 5 min, por provedor configurado:

- um prompt de 10 tokens no modelo mais barato da cadeia;
- mede status, latência e custo;
- não usa dados de lead;
- grava em `llm_calls` com `tarefa = "probe"` (custo desprezível).

## Contabilidade

Toda chamada grava uma linha em `llm_calls`:

`id`, `lead_id`, `tarefa` (`midia`/`decisao`/`geracao`/`auditoria`/`copy`/`probe`), `provedor`, `modelo`, `tokens_in`, `tokens_out`, `custo_usd`, `latencia_ms`, `status` (`ok`/`erro`/`fallback`/`parse_falhou`), `fallback_de`, `criado_em`.

É dessa tabela que saem A5, A6, A8, A10 e o custo por lead. O `Gasto` do Faro é do painel; não misturar.

Dedup de alerta: tabela `alert_state` (`chave`, `aberto_desde`, `ultimo_envio`, `mensagem_id`), para não repetir a cada worker.

## O que não alertar

- Uma falha isolada que o fallback resolveu em < 30 s (fica só no log).
- Sonda lenta uma vez.
- Custo por chamada — só o agregado.
- Toda mensagem precisa de uma ação. Alerta sem ação vira ruído e o Telegram é silenciado.

## Pendências

1. Teto mensal em **R$ 150** (D32). No piloto (120/semana) o gasto fica em R$ 52–77 e A9 não deve disparar; a 300/semana subiria para R$ 129–190, então revise o teto antes de aumentar o volume.
2. **Endpoint de saldo do Zen não verificado.** O `/console/api/inference#cost` devolve custo por requisição; saldo pode não ter API pública. Até confirmar, A2 usa a soma de `llm_calls` contra o valor de crédito comprado (registrado manualmente no `.env` ou numa tabela `config`).
3. OpenRouter devolve `402` quando o crédito acaba — é o sinal mais confiável de A2 nesse provedor.
