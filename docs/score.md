# Score de qualificação (Q4)

Fórmula versionada para decidir quem avança. Prioridade declarada pelo operador: **(1) sem site → (2) contato → (3) dados da empresa**. A ordem é imposta por **tetos por camada**, não só por peso: contato e empresa nunca compensam um status de site ruim.

`SCORE_VERSAO = "score_v1"` no código. Mudou a regra, muda a versão e registra em `docs/decisions.md`.

## Camada 1 — Sem site (0–50, define o teto)

| Status | Pontos | Teto do score |
| :--- | ---: | ---: |
| Sem site (nem rede social) | 50 | 100 |
| Só rede social no campo `site` (Instagram/Facebook) | 45 | 90 |
| Domínio próprio parqueado ou com erro | 30 | 65 |
| Domínio próprio fora do ar (instável) | 20 | 55 |
| Site próprio ativo e funcional | **hard-stop** | — |

- `site` é classificado por `classificarSite()` no Faro: `nenhum`, `social`, `proprio`. Nunca confie em `site != null`.
- **Bônus MX (+10):** domínio próprio existe, tem registro MX e nenhum site no ar. Soma depois da camada 1, nunca fura o teto.
- Site ativo: `etapa=DESCARTADO`, `motivoDescarte=fora_do_perfil`. Sem Apollo, sem SMTP, sem LLM.

## Camada 2 — Informações de contato (0–35)

| Sinal | Pontos |
| :--- | ---: |
| WhatsApp/celular válido (DDD + 9 dígitos) | 15 |
| Telefone fixo válido | 8 |
| E-mail verificado por SMTP | 20 |
| E-mail inferido/não verificado | 10 |
| Perfil no Instagram | 5 |

Teto da camada: **35**. Instagram só preenche o que falta — nunca infla um lead que já tem WhatsApp e e-mail.

## Camada 3 — Informações da empresa (0–15)

| Sinal | Pontos |
| :--- | ---: |
| Nota ≥ 4,5 | 6 |
| Nota 4,0–4,49 | 4 |
| Nota 3,0–3,99 | 2 |
| Avaliações ≥ 100 | 4 |
| Avaliações 30–99 | 3 |
| Avaliações 10–29 | 2 |
| Avaliações 3–9 | 1 |
| Endereço preenchido | 1 |
| Categoria preenchida | 1 |
| `linkMaps` presente | 1 |
| Foto de capa | 1 |
| Instagram (completude) | 1 |

Teto da camada: **15**. Nota e volume são independentes; ausência de avaliações vale 0, não penaliza.

## Cálculo

```text
score = min(
  pontos_site + bonus_mx + pontos_contato + pontos_empresa,
  teto_site
)
```

## Faixas de decisão

| Faixa | Resultado |
| :--- | :--- |
| ≥ 60 | `qualificado` — segue para mídia/site |
| 45–59 | `reavaliar` — não gasta LLM; volta em 30 dias ou com novo sinal |
| < 45 | `descartado` (`fora_do_perfil`) |
| site ativo | `descartado` imediato, independente da pontuação |
| sem nenhum canal de contato | tenta Apollo uma vez; persistindo, `reavaliar` com motivo `sem_contato` |

## Ordem de execução (resolve a circularidade)

1. Coleta → classifica site → aplica hard-stop ou camada 1.
2. Soma contato conhecido (telefone do Maps) e empresa.
3. Se (`score ≥ 60`) **ou** (`sem site` e `score ≥ 55`), e sem e-mail → Apollo (`score` provisório, sem os 20 pontos de e-mail).
4. Sonda SMTP só para quem tem e-mail; recalcula com 20/10/0.
5. Abaixo do corte, para. Acima, segue.

Isso preserva a cota do Apollo: só quem já passou pelo site e pelo contato chega lá.

## Casos de teste

| Cenário | Conta | Score |
| :--- | :--- | ---: |
| Sem site, WhatsApp + e-mail verificado, nota 4,8, 120 avaliações, tudo completo | 50+15+20+6+4+3+2 | **100** |
| Sem site, WhatsApp, sem e-mail, nota 4,2, 40 avaliações, endereço+categoria+foto | 50+15+4+3+2+1 | **75** |
| Só Instagram, WhatsApp + e-mail verificado, nota 4,9, 60 avaliações, completo | 45+15+20+6+3+3+2 = 94 → teto 90 | **90** |
| Domínio só com MX, WhatsApp, sem e-mail, nota 4,0, 20 avaliações | 50+10+15+4+2 | **81** |
| Domínio parqueado, fixo + e-mail verificado, nota 3,8, 12 avaliações, endereço+categoria | 30+8+20+2+2+2 | **64** |
| Domínio fora do ar, WhatsApp + e-mail verificado, nota 4,5, 80 avaliações | 20+35+6+3 = 64 → teto 55 | **55** (reavaliar) |
| Sem site, só fixo, sem nota, sem avaliações | 50+8 | **58** (Apollo primeiro; sem e-mail, reavaliar) |
| Sem site, sem contato, empresa completa | 50+15 = 65, mas sem canal | **65** → Apollo; sem e-mail, `reavaliar / sem_contato` |
| Site próprio ativo, nota 5,0, 300 avaliações | hard-stop | **descartado** |

## Persistência

Adicionar ao `Negocio` (Fase 2): `score Int?`, `scoreVersao String?`, `scoreDetalhe String?` (JSON com os pontos por critério). Sem o detalhe não é possível auditar por que um lead foi descartado nem comparar versões da fórmula.

## Invariantes

1. Hard-stop nunca é vencido por pontuação.
2. Teto da camada 1 é absoluto: contato e empresa não sobem a faixa.
3. Lead sem canal não avança, mesmo com score ≥ 60.
4. `scoreDetalhe` sempre preenchido, inclusive em descarte.
5. Reavaliar não consome Apollo, LLM nem prévia.
6. Apollo roda com score ≥ 60, ou ≥ 55 quando o lead não tem site; os 75 créditos/mês são o teto absoluto.
