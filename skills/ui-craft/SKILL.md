---
name: ui-craft
description: Desenvolve interfaces web com React + Vite, shadcn/ui, blocos do shadcnblocks.com, Tailwind v4, Lenis (smooth scroll), GSAP e Motion (Framer Motion), seguindo regras anti-slop e boas práticas de UI/UX. Use SEMPRE que o usuário pedir landing page, site, hero, pricing, testimonials, footer, navbar, dashboard, componente de UI, tema, animação de scroll, micro-interações ou "interface bonita/profissional" em React, mesmo que não cite as bibliotecas. Também use ao revisar ou refatorar UI que pareça genérica, "feita por IA", sem identidade ou com problemas de acessibilidade, responsividade ou animação. Termos em inglês que também ativam esta skill - build a landing page, shadcn, shadcnblocks, hero section, pricing section, smooth scroll, scroll animation, GSAP, Framer Motion, design system, theme tokens. Em landing pages, carregue também `aida-high-converting-landing-page` para estratégia/copy/conversão; o contrato de tema em `references/themes.md` é obrigatório em toda interface e as cores são definidas pelo usuário.
---

# UI Craft

Skill para construir interfaces React que parecem desenhadas por uma pessoa com critério, e não geradas em série. A stack é fixa; o que muda de projeto para projeto é a **direção de design** e os **tokens do tema**.

## Hierarquia de skills (leia antes de qualquer pedido de interface)

Esta é a skill de entrada para UI. O contrato visual em `references/themes.md` é **obrigatório em toda interface**; em landing pages, carregue também `aida-high-converting-landing-page`.

| Skill / referência | Decide | Precedência |
| :--- | :--- | :--- |
| `aida-high-converting-landing-page` | Gate estratégico (ICP, promessa, benefícios, diferenciais, dados), copy, prova social, conversão e identidade informada pelo usuário | Prevalece em dados, pessoas, avaliações, identidade e estrutura da landing page — nunca inventar |
| `references/themes.md` (antiga skill `ui-themes`) | Tema visual (escolha obrigatória entre as 20 opções) e contrato de 10 parâmetros | Prevalece em aparência e movimento sobre os padrões genéricos de anti-slop |
| `ui-craft` (esta skill) | Stack, componentes, estados, acessibilidade, performance e revisão | Implementação |

**Regra das cores:** o usuário fornece os valores (HEX/nomes ou referência da marca); as skills definem **onde** cada cor é usada — fundo base, superfície de card, texto primário, texto secundário e acento — e travam isso nos tokens. Não escolher a paleta no lugar do usuário sem autorização explícita (skill AIDA, §2).

## Stack e papel de cada peça

| Peça | Papel | Regra de ouro |
|---|---|---|
| React + Vite + TypeScript | Base do app | Componentes pequenos, tipados, um por arquivo |
| Tailwind v4 | Estilo | Só tokens semânticos, nunca cores hardcoded |
| shadcn/ui | Primitivos (button, input, dialog…) | O código vive no projeto; edite à vontade |
| shadcnblocks.com | Blocos de seção (hero, pricing, footer…) | Ponto de partida, nunca resultado final |
| Motion (`motion/react`) | Animação de componente: entrada/saída, hover, layout, gestos | Padrão para quase tudo |
| GSAP + ScrollTrigger | Animação guiada por scroll, timelines longas, pin, scrub | Só onde Motion não alcança |
| Lenis | Smooth scroll | Camada de scroll apenas; não anima nada sozinho |

## Regras antes de escrever a tela
Antes de escrever qualquer tela ou componente, siga estas seis regras. Elas valem para todo projeto e não dependem da direção de design.
1. Todo componente interativo tem os seis estados (repouso, hover, foco visível, ativo, carregando, desabilitado), incluindo foco visível e carregando.
2. Toda tela de lista tem quatro estados: cheia, vazia, carregando e erro.
3. Modal só quando existe uma decisão; confirmação é toast.
4. Tooltip nunca carrega informação essencial, porque some no celular.
5. Mobile-first: a tela precisa funcionar em 360 px antes de existir em 1440 px.
6. Borda de 1 px em vez de sombra, e sombra só no que realmente flutua (padrão; o tema escolhido em `references/themes.md` prevalece, ex.: sombra dura no neubrutalismo).

Detalhes e exemplos de cada uma em `references/anti-slop.md` e `references/ux-checklist.md`.

## Escolha de componentes (resumo)
Consulte `references/component-rules.md` para regras completas, código e exceções.

| Pergunta | Resposta |
|---|---|
| Liga/desliga com efeito imediato | Toggle |
| Aceite de termos, preferências em lote, filtros combináveis | Checkbox (+ Salvar no fim, quando for lote) |
| 2–3 opções à vista, uma marcada | Radios |
| 4–12 opções / mais de 12 opções | Select / Combobox com busca |
| Escolher qual ação executar | Dropdown menu |
| Alternativas do mesmo tipo (até 5) / itens longos e independentes | Abas / Accordion |
| Estado de um item | Badge, 1 palavra (máx. 2) |
| Frase curta que some sozinha / conteúdo com link, botão ou várias linhas | Tooltip / Popover |
| Precisa decidir / só avisar | Modal (nunca popup) / Toast |
| Mensagem sobre um campo / sobre algo na página | Inline (some ao corrigir) / Toast |
| Estrutura pode mudar / página inteira fixa / pedaço ou botão | Spinner / Skeleton / Spinner |

Também obrigatórios: botão com os seis estados detalhados (anel de foco 2 px com offset 3 px), breadcrumbs em toda página interna, input com label + placeholder + helper/erro, erros (exceto inline) com título e próximos passos, telas 404/401/403/500/503 desenhadas, e as regras de mobile da seção 9 do guia.

## Fluxo de trabalho

Siga a ordem. Pular a etapa 1 é a causa mais comum de resultado genérico.

### 1. Identidade, tema e direção de design (antes de qualquer código) — obrigatório
1. **Solicite ao usuário, explicitamente, antes de inferir qualquer coisa:**
   - **Identidade visual** existente: cores (HEX/nomes), tipografia, logo/referência e diretrizes. Se a marca ainda não tiver identidade, pergunte se ele autoriza criar uma proposta do zero — nunca assuma (skill AIDA, §2).
   - **Tema visual:** apresente as opções disponíveis em `references/themes.md` (os 20 temas) e peça ao usuário que escolha um. Use o "Atalho rápido" apenas para sugerir; nunca aplique sem escolha/confirmação.
2. **Cores:** o usuário define os valores; as skills definem os papéis — fundo base, superfície de card, texto primário, texto secundário e acento — e você os trava nos tokens (etapa 2). Não invente a paleta.
3. Com isso definido, descreva em poucas linhas: **para quem é**, a **única ação principal**, o **tom** coerente com o tema, o **par tipográfico** (display + texto; evite o default sem decisão consciente) e **um gesto marcante** (composição, animação ou textura) que torne a página reconhecível.
4. Leia `references/themes.md` por completo nesta etapa: o contrato de 10 parâmetros e a auditoria são obrigatórios.

### 2. Setup e tema
Leia `references/setup.md` para comandos, `vite.config.ts` e alias `@/`. Depois configure o tema **antes** de usar componentes:
- Converta os 10 parâmetros de `references/themes.md` em tokens: variáveis CSS geradas pelo `shadcn init` (cores informadas pelo usuário, convertidas para OKLCH, e `--radius`), mais tokens próprios no `@theme` (`--spacing-section`, fontes, sombras, durações e easings).
- As cores vêm do usuário; os papéis (fundo, superfície, texto primário/secundário, acento) e o restante da aparência seguem o contrato do tema.
- Todo componente e bloco deve consumir esses tokens (`bg-primary`, `text-muted-foreground`, `rounded-lg`, `py-section`). Trocar o visual do site inteiro deve exigir mexer em um único arquivo.

### 3. Componentes e blocos
1. Para primitivos, use `npx shadcn@latest add <componente>`. Prefira compor os do shadcn a criar do zero.
2. Para seções, procure primeiro em shadcnblocks.com (hero, pricing, testimonials, features, footer, navbar, CTA, FAQ…). Instale ou copie conforme a documentação atual do site (alguns blocos são Pro e exigem credencial do usuário; se não houver acesso, monte o bloco com os componentes shadcn e diga isso ao usuário). **Em landing page, a skill AIDA prevalece na estrutura:** não use navbar amplo, blog ou links de redes sociais que tirem o visitante do fluxo de conversão.
3. **Adapte todo bloco ao projeto**: troque cores e raios por tokens, reescreva o copy, ajuste hierarquia e espaçamento, remova o que não serve. Um bloco colado sem adaptação é slop.
4. Nunca invente nomes de blocos ou URLs do shadcnblocks. Se não puder consultar o catálogo, diga isso e construa a seção a partir de primitivos.

### 4. Composição da página
- Ritmo vertical: alterne seções densas e seções respirando; varie largura de container e alinhamento.
- Uma ação principal por viewport. Botão primário único, secundários com menos peso.
- Conteúdo real e específico ao negócio do usuário. Se não houver, **peça ao usuário** e marque claramente como placeholder — nunca invente dados, pessoas, avaliações ou identidade (skill AIDA, §2).

### 5. Motion
Leia `references/animation.md` antes de escrever qualquer animação. Resumo das regras:
- **Motion** para componentes (fade/slide de entrada, AnimatePresence, layout, hover/tap).
- **GSAP** para scroll-driven (ScrollTrigger, pin, scrub, timelines). Sempre com `useGSAP` para limpeza automática.
- **Lenis** sincronizado com o ticker do GSAP quando os dois coexistem.
- Nunca dois sistemas animando o mesmo elemento ou a mesma propriedade.
- Anime só `transform` e `opacity` como padrão; `backdrop-filter` e deriva de gradiente só quando fizerem parte da assinatura do tema escolhido (`references/themes.md`), de forma contida, sem animar layout e sempre com `prefers-reduced-motion`.
- Movimento serve a hierarquia e ao feedback, não decoração. Se remover a animação não muda a compreensão nem a sensação de qualidade, remova.

### 6. Revisão final
1. Rode `npm run build` e `npm run lint` (ou `tsc --noEmit`) quando tiver ambiente, e corrija erros.
2. Percorra `references/anti-slop.md` e `references/ux-checklist.md` e corrija antes de entregar.
3. Percorra a Fase 4 de `references/themes.md` e audite cada componente contra o contrato do tema escolhido — nenhum componente pode misturar tokens de outro tema.
4. **Verifique se o Playwright MCP está disponível** (`references/playwright-audit.md`, seção 0). Se estiver, rode a auditoria completa: navegação entre páginas, performance de carregamento, screenshots em várias larguras, medição de CSS (contraste, espaçamento, alinhamento), interação com botões e inputs, e console/rede. Se **não** estiver, **pergunte ao usuário** se pode instalar e usar; nunca instale sem a confirmação dele. Se ele recusar, faça só o checklist manual e informe o que não foi verificado.

## Anti-slop: o essencial
Slop não é erro de programação: são decisões que ninguém tomou e que a IA preencheu com o padrão dela. Detalhes, sintomas e alternativas em `references/anti-slop.md`. Comece pelos seis que denunciam a interface de longe:
1. **Componente sem estado**: todo interativo tem repouso, hover, foco, ativo, carregando e desabilitado.
2. **Modal pra tudo**: toast para avisar, modal só para decidir.
3. **Tooltip com texto longo**: explicação vai em helper abaixo do campo, nunca em balão de hover.
4. **Vazio que parece erro**: diga o que apareceria, por que está vazio e dê um botão de saída.
5. **Tela que só existe em 1440**: mobile-first e teste em 360 px antes de dar por pronto.
6. **Card que flutua sem motivo**: borda de 1 px, canto ~10 px, sombra só para o que realmente abre.

Outros cortes importantes (são **padrões**: o tema escolhido em `references/themes.md` prevalece sobre eles — ex.: sombra dura no neubrutalismo, vidro no glassmorphism):
- Sem gradiente roxo→azul genérico, blobs de blur, glassmorphism em tudo, texto com gradiente em todo título.
- Sem emoji como ícone. Use um conjunto de ícones consistente (lucide-react já acompanha o shadcn).
- Sem grid de 3 cards idênticos como solução padrão para tudo.
- Sem copy de IA: "Revolucione", "Eleve", "Desbloqueie", "Perfeitamente integrado", "Nosso objetivo é…".
- Sem depoimentos, logos, métricas ou avaliações inventados apresentados como reais.
- Sem `rounded-2xl shadow-xl` em tudo; o raio e a sombra vêm do tema e seguem a regra do item 6.
- Sem bounce, parallax exagerado, tudo entrando de baixo com fade ao mesmo tempo.

## UI/UX: o essencial
Checklist completo em `references/ux-checklist.md`. Inegociáveis:
- HTML semântico, navegação por teclado, `:focus-visible` visível, contraste mínimo 4.5:1 para texto.
- Alvos de toque de pelo menos 44×44 px; mobile-first; sem scroll horizontal acidental.
- Todo componente interativo tem estados: hover, focus, active, disabled, loading, erro, vazio. Feedback na menor escala de interrupção possível (inline → toast → banner → modal só para decidir).
- Formulários com label visível, mensagem de erro específica perto do campo e tipo/`autocomplete` corretos.
- Imagens com dimensões definidas (sem CLS), `alt` útil, `loading="lazy"` abaixo da dobra.
- Idioma da interface igual ao do usuário (pt-BR por padrão se ele escreve em português): `<html lang="pt-BR">`, datas, moeda e pluralização corretos.

## Formato da entrega
1. Resuma em 3–5 linhas o tema escolhido pelo usuário, a direção de design adotada e os tokens principais; indique que as cores vieram do usuário (ou foram autorizadas por ele).
2. Entregue o código organizado: `src/components/ui/` (shadcn), `src/components/blocks/` (seções), `src/components/` (próprios), `src/index.css` (tokens).
3. Liste o que foi instalado (`npx shadcn add …`, `npm i …`) e o que depende de ação do usuário (licença do shadcnblocks, fontes, imagens reais).
4. Diga o que ficou como placeholder.

## Quando algo der errado
- **Estilo do shadcn quebrado**: confirme o `@import "tailwindcss"`, o plugin `@tailwindcss/vite` e o alias `@/` no `vite.config.ts` e nos `tsconfig`.
- **Scroll travado ou pulando com Lenis**: veja a seção de problemas em `references/animation.md`.
- **Auditoria automatizada (Playwright MCP)**: roteiro completo em `references/playwright-audit.md`.
- **ScrollTrigger calculando posição errada**: chame `ScrollTrigger.refresh()` depois de imagens/fontes carregarem e confirme que o Lenis está sincronizado.
