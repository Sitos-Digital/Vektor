# Checklist de UI/UX

## Hierarquia e foco
- Uma ação primária por tela/viewport; secundárias com menos peso visual.
- O que o usuário vê primeiro responde: o que é isso, para quem, o que faço agora.
- Títulos descrevem o conteúdo; não pule níveis (`h1` único, depois `h2`, `h3`).
- Agrupe por proximidade antes de usar caixas e bordas.

## Tipografia e espaçamento
- Escala tipográfica definida (ex.: 14/16/18/24/32/48/64). Corpo ≥ 16 px.
- `line-height` ~1.5 para texto corrido, ~1.1–1.2 para títulos grandes.
- `text-balance` em títulos e `text-pretty` em parágrafos.
- Espaçamento múltiplo da base (4 ou 8 px) e coerente entre seções.

## Cor e contraste
- Texto normal ≥ 4.5:1; texto grande e componentes de UI ≥ 3:1.
- Nunca comunique estado só por cor (erro/sucesso com ícone e texto também).
- Cores semânticas (`destructive`, `success`, `warning`) vêm do tema.
- Teste claro e escuro, se ambos existirem, e estados desabilitados.

## Acessibilidade
- HTML semântico: `header`, `nav`, `main`, `section`, `footer`, `button`, `a`, `ul`. Botão faz ação; link navega.
- Teclado: tudo operável com Tab/Shift+Tab/Enter/Esc/setas; ordem de foco lógica; sem armadilha de foco (modais devolvem foco ao fechar; shadcn/Radix já cuida disso, não quebre).
- `:focus-visible` sempre visível e com contraste; nunca `outline: none` sem substituto.
- Link "Pular para o conteúdo" em páginas longas.
- Imagens informativas com `alt` descritivo; decorativas com `alt=""`.
- Botões só com ícone têm `aria-label`.
- Respeite `prefers-reduced-motion` e `prefers-color-scheme` quando fizer sentido.

## Responsividade
- Mobile-first; teste 360, 768, 1024, 1440 px.
- Alvos de toque ≥ 44×44 px com espaço entre eles.
- Sem scroll horizontal acidental; tabelas largas com scroll próprio ou layout em cartões.
- Navegação mobile utilizável com uma mão (sheet/drawer do shadcn).
- Use `dvh`/`svh` em vez de `vh` para seções de tela cheia em mobile.

## Estados de interface
Todo componente interativo e todo dado assíncrono cobre:
- hover, focus, active, disabled
- loading (skeleton para conteúdo, spinner só para ações curtas)
- vazio (explique e ofereça o próximo passo)
- erro (diga o que houve e como resolver; ofereça tentar de novo)
- sucesso (confirmação clara, sem bloquear o fluxo)

## Escada de interrupção (feedback)
Use o menor nível que resolve; modal é o mais alto e confirmar não é decidir.
1. **Inline**: o próprio elemento confirma ("Salvo", check no botão).
2. **Toast** (sonner): sucesso ou aviso que não exige ação; some sozinho. Erro com ação (desfazer, tentar de novo) permanece mais tempo.
3. **Banner/alerta na página**: informação que precisa continuar visível.
4. **Modal / AlertDialog**: só para decisão (excluir, sair sem salvar, escolha obrigatória). Sempre com botão claro de cancelar e Esc.

## Ajuda contextual
- Tooltip: no máximo uma linha, rótulo de ícone ou atalho. Não existe no toque, então nunca guarde informação essencial nele.
- Explicação de campo: helper text visível abaixo do campo, ligado por `aria-describedby`.
- Conteúdo longo e opcional: popover por clique/toque ou link "Saiba mais".

## Telas de lista: quatro estados
Toda tela que lista dados (tabela, feed, resultados, inbox) implementa os quatro estados, desenhados antes de a tela ser considerada pronta:
1. **Cheia**: dados reais, com ordenação/filtro/paginação quando fizer sentido.
2. **Vazia**: ver "Estados vazios" abaixo.
3. **Carregando**: skeleton com o formato da lista (mesma altura das linhas, sem pulo de layout), não só um spinner solto.
4. **Erro**: diz o que houve e oferece "Tentar de novo"; não apaga dados já exibidos se houver.
Teste forçando cada estado (rede lenta, filtro sem resultado, falha de requisição).

## Estados vazios
- Responda: o que apareceria aqui, por que está vazio, e qual é a próxima ação (botão).
- Distinga vazio de primeiro uso, vazio por filtro ("Limpar filtros") e erro de carregamento ("Tentar de novo").

## Formulários
- Label visível acima do campo; placeholder não substitui label.
- `type`, `inputMode` e `autocomplete` corretos (`email`, `tel`, `one-time-code`…).
- Validação no `blur`/`submit`, mensagem específica junto ao campo, vinculada por `aria-describedby`.
- Botão de envio com estado de carregamento; evite desabilitá-lo sem explicar o porquê.
- Pedir só o essencial. Marque o que é opcional, não o que é obrigatório, se a maioria for obrigatória.
- Use `react-hook-form` + `zod` com os componentes `form` do shadcn para formulários não triviais.

## Navegação
- O usuário sempre sabe onde está (item ativo na nav, breadcrumbs quando há profundidade).
- Header com no máximo 5–7 itens; CTA principal destacado.
- Footer útil: links reais, contato, legal; não um repetidor do header.
- Links com texto significativo; evite "clique aqui".

## Landing pages
- Acima da dobra: proposta de valor clara, prova ou contexto, CTA.
- Hero com imagem visual real do negócio (profissional/produto/local ou logo/símbolo/monograma); seção de Benefícios com imagens em todos os blocos somente quando houver fotos reais aprovadas — sem fotos reais, não adicionar imagens nessa seção; nunca placeholder ou imagem quebrada.
- Prova social real e específica (nome, cargo, resultado) ou nenhuma.
- Preços: mostre o que está incluso, destaque um plano com critério, diga o que acontece no fim do período grátis.
- FAQ para objeções reais; CTA repetido no fim.
- Evite pop-ups e banners bloqueando o conteúdo na entrada.

## Dashboards e apps
- Densidade maior é ok, mas com hierarquia: KPIs, tendência, detalhe.
- Tabelas com ordenação, filtros e paginação/virtualização; números alinhados à direita com fonte tabular (`tabular-nums`).
- Ações destrutivas pedem confirmação e permitem desfazer quando possível.
- Feedback imediato (optimistic UI) para ações frequentes.

## Performance (impacta UX)
- LCP: imagem do hero com dimensões, `fetchpriority="high"` e formato moderno (WebP/AVIF).
- Sem CLS: reserve espaço para imagens, embeds e fontes (`font-display: swap`, fontes self-hosted).
- Lazy-load do que está abaixo da dobra; `React.lazy` em rotas e blocos pesados.
- Bundle: importe só o que usa (ícones nomeados do lucide, plugins do GSAP necessários).
- Smooth scroll e animações não podem derrubar o FPS em celular mediano.

## Internacionalização (pt-BR)
- `<html lang="pt-BR">`; `Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })`; `Intl.DateTimeFormat("pt-BR")`.
- Textos em português ocupam mais espaço que em inglês: teste botões e nav com rótulos longos.
- Evite misturar idiomas na interface sem motivo.

## Auditoria com Playwright MCP
Verifique se o Playwright MCP está disponível. Se não estiver, pergunte ao usuário se pode instalar e usar (roteiro em `references/playwright-audit.md`). Com ele disponível, além de tudo acima:
- [ ] Todas as páginas navegáveis, sem 404 e sem links mortos
- [ ] Performance medida na build de produção (LCP ≤ 2,5 s, CLS ≤ 0,1)
- [ ] Screenshots de cada página em 360, 390, 768, 1024, 1440 e 1920 px, conferidos
- [ ] Contraste, espaçamento e alinhamento medidos via CSS computado
- [ ] Botões, inputs, modais e demais interativos testados (inclusive clique duplo e erros de formulário)
- [ ] Console sem erros nem avisos relevantes, sem requisições falhando
- [ ] Relatório `audit/report.md` com gravidade e correções

## Antes de entregar
- [ ] Build e lint passam
- [ ] Navegação só por teclado funciona
- [ ] Contraste verificado nos pares principais
- [ ] 360 px sem quebra
- [ ] Toda tela de lista tem os quatro estados (cheia, vazia, carregando, erro), e o vazio tem botão de saída
- [ ] Nenhum modal usado só para confirmar sucesso; nenhuma informação essencial em tooltip
- [ ] Cards estáticos sem sombra grande nem "pulinho" no hover
- [ ] Reduced motion respeitado
- [ ] Sem conteúdo falso apresentado como real
