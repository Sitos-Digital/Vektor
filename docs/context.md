# Contexto de domínio

Vocabulário compartilhado, estados do lead e invariantes. Detalhe narrativo fica em `planning.md`; o contrato técnico do Faro em `docs/faro.md`.

## Vocabulário

| Termo | Significado |
| :--- | :--- |
| **Lead / negócio** | Estabelecimento local coletado. No Faro é o modelo `Negocio`. |
| **Célula** | Par `nicho × região`, ex.: `estetica × campo-mourao-pr`. Unidade de aposta do Thompson sampling. |
| **Thompson sampling** | Sorteio de célula por Beta(`alpha`, `beta`) usando o histórico de resposta/conversão. |
| **Quarentena** | Célula esgotada, bloqueada por 90 dias (`quarentena_ate`). |
| **Score** | Qualificação do lead (site, contato, empresa). Corte em 60 — regras completas em `docs/score.md`. |
| **Bônus MX** | Domínio próprio sem site, apenas com MX (e-mail corporativo). |
| **Hard-stop** | Descarte imediato por site próprio ativo e funcional (`temSiteProprio`). |
| **Prévia** | Página gerada de um `Modelo` + `valores`, publicável no Cloudflare, `noindex`, expira em 30 dias. |
| **Site pago** | Entrega definitiva no Cloudflare Pages, em domínio do cliente ou `<nome-empresa>.sitos.digital`; **indexável** e sem expiração (não é prévia). |
| **Contrato de nicho** | Schema JSON por segmento (ex.: CRO obrigatório em odontologia). |
| **Toque (touch)** | Uma tentativa de contato registrada em `outreach_touches`. |
| **D0 / F1 / F2** | E-mail inicial e dois follow-ups em D0 / D+3 / D+6. |
| **Escalada** | Troca de canal: e-mail → WhatsApp (D+9 ou hard bounce) → Fila Instagram. |
| **Fila assistida** | Lista no painel onde o operador copia a copy, baixa o print e marca o DM como enviado. |
| **Supressão** | Opt-out permanente, em hash SHA-256 de e-mail/telefone/domínio. |
| **Subestado** | Estado fino do sidecar, dentro de uma das 6 etapas do Faro (ver D13). |
| **SVG otimizado** | Logo/símbolo vetorizado (vtracer/potrace) e passado por `svgo`. |

## Estados do lead

O Faro tem **6 etapas fixas**, validadas por `ehEtapa()`. O sidecar acrescenta `subestado` (coluna nullable em `Negocio`) para o que não cabe nelas.

```text
ENCONTRADO
 ├─ subestado: novo → enriquecendo → reavaliar | descartado
 └─ subestado: qualificado
      └─ PREVIA_PRONTA
           └─ CONTATADO
                ├─ subestado: email_d0 | email_f1 | email_f2
                ├─ subestado: validando_whatsapp
                ├─ subestado: whatsapp
                ├─ subestado: fila_instagram
                └─ subestado: sem_resposta
                     └─ RESPONDEU → FECHADO
DESCARTADO em qualquer ponto (com `motivoDescarte`)
```

- **Opt-out** não é etapa: grava hash de supressão e move para `DESCARTADO` com motivo.
- **Fila Instagram** é `CONTATADO` + `subestado=fila_instagram`; não existe etapa própria.
- **Reset de cadência** nunca volta a etapa; só muda `subestado` e `outreach_touches`.

## Como o Thompson aprende

- **Sucesso:** resposta humana (não automática) em qualquer canal, ou negócio `FECHADO`.
- **Falha:** opt-out, hard bounce ou ausência de resposta após D+9.
- `alpha += sucesso`, `beta += falha`, célula atualizada uma vez por lead, nunca por toque.
- Célula com `alpha + beta ≥ 30` e taxa de sucesso < 2% entra em quarentena de 90 dias mesmo antes do fim natural.

## Invariantes

1. Nenhum toque sem passar por supressão e sem contato validado.
2. Nenhuma prévia antes de mídia classificada e auditoria visual aprovada.
3. Toda prévia carrega `noindex`, `expiraEm` de 30 dias **e** remoção no Cloudflare pelo job de expiração. O site pago é o oposto: indexável e permanente.
4. Todo evento de canal gera linha em `outreach_touches` com canal, tentativa, dia da semana e hora.
5. Um canal ativo por vez; a escalada pausa o anterior (`conversaPausada` no WhatsApp quando aplicável).
6. Célula em quarentena não é sorteada até `quarentena_ate`.
7. O mesmo `place_id`, CNPJ ou domínio normalizado nunca entra duas vezes.
8. `etapa` só recebe os 6 valores do Faro; qualquer outro nome é bug.
9. Texto que vai ao lead passa pela lista negra (`POST /api/v1/lista-negra/checar`).
10. Contato sem resposta há 90 dias é anonimizado; opt-out mantém apenas o hash e bloqueia para sempre.
11. Nenhuma imagem de pessoa é publicada em prévia ou site, mesmo que exista em `lead_media`.
12. Resposta de lead é tratada em até 4 h úteis; a cadência fica pausada até a aprovação.
13. Custo de LLM por lead nunca passa de R$ 2,00; ao estourar, a geração para e registra.

## Entidades

### Existentes no Faro (não recriar)

`Negocio`, `Evento`, `Modelo`, `Previa`, `EventoPrevia`, `ItemListaNegra`, `Skill`, `Cobranca`, `Cliente`, `Site`, `SiteChecagem`, `Gasto`.

### A acrescentar (patches no fork)

| Tabela | Papel | Campos-chave |
| :--- | :--- | :--- |
| `thompson_cells` | Aposta por célula | `nicho`, `regiao`, `alpha`, `beta`, `quarentena_ate`, `ultima_coleta`; único (`nicho`,`regiao`) |
| `lead_media` | Ativos visuais | `negocio_id`, `origem`, `categoria` (5 classes), `url_original`, `svg_otimizado`, `aprovado` |
| `outreach_touches` | Histórico de contato | `negocio_id`, `canal`, `tentativa_tipo`, `enviado_em`, `dia_semana_envio`, `hora_envio`, `respondeu_em`, `status` |
| `suppression_hashes` | Opt-out permanente | `hash_sha256` único, `motivo`, `criado_em` |
| `instagram_queue` | Fila assistida | `negocio_id` único, `texto`, `print_url`, `enviado_em`, `criado_em` |
| `llm_calls` | Contabilidade de LLM | `lead_id`, `tarefa`, `provedor`, `modelo`, tokens, `custo_usd`, latência, status, fallback |
| `alert_state` | Dedup de alertas | `chave`, `aberto_desde`, `ultimo_envio`, `mensagem_id` |
| `sidecar_counters` | Contadores | chave/valor (Apollo mensal, tentativas de expansão) |
| `Negocio.subestado` | Estado fino | `String?` com os valores acima |
| `Negocio.email` | Contato de e-mail | `String?`; usado pela cadência e pelo opt-out |
| `Negocio.score*` | Score | `score Int?`, `scoreVersao String?`, `scoreDetalhe String?` (JSON) |

As cinco categorias de mídia são fixas: `logo`, `simbolo`, `pessoas`, `local`, `produto_ou_servico`. Apenas as duas primeiras passam por vetorização; `pessoas` nunca é publicada (D34).

Status de um toque em `outreach_touches`: `enviado`, `respondeu`, `bounce_hard`, `bounce_soft`, `optout`. Abertura de e-mail não é rastreada (D41); clique é medido no `EventoPrevia` do Faro.
