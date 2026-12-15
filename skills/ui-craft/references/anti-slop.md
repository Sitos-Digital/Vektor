# Regras anti-slop

Nenhum destes é erro de programação. São **decisões que ninguém tomou**, e a IA preencheu com o padrão dela. Antes de entregar, procure estes seis primeiro: são os que denunciam a interface de longe.

## Os seis padrões que "dá pra reconhecer de longe"

### 1. Componente sem estado
**Sintoma:** botão com repouso e hover, e mais nada. Sem foco, sem carregando, sem desabilitado. Funciona na demonstração e falha no primeiro clique duplo.
**Regra:** todo componente interativo nasce com os seis estados: repouso, hover, `:focus-visible`, ativo (pressionado), carregando e desabilitado. Botão de envio em estado "carregando" ignora novos cliques (`disabled` + `aria-busy`), mostra spinner ou texto de progresso e mantém a largura para não pular o layout. Use as variantes (`cva`) do componente shadcn em vez de reescrever.

### 2. Modal pra tudo
**Sintoma:** a tela inteira trava para avisar que algo deu certo ("E-mail salvo ✓"). Modal é o degrau mais alto da escada de interrupção, e confirmar não é decidir.
**Regra:** escolha o menor nível de interrupção que resolve:
1. Mudança inline (o próprio botão ou campo confirma: "Salvo").
2. **Toast** (sonner no shadcn) para avisar sucesso ou informação, sem bloquear.
3. Banner/alerta na página para algo que precisa permanecer visível.
4. **Modal/AlertDialog só para decidir**: ação destrutiva, irreversível ou que exige escolha antes de continuar.
Toast de sucesso some sozinho; toast de erro com ação (desfazer, tentar de novo) fica mais tempo.

### 3. Tooltip com texto longo
**Sintoma:** três linhas de explicação num balão que só aparece no hover. No celular ninguém nunca vai ler isso, e a informação era essencial.
**Regra:** tooltip é para rótulo curto (uma linha, de preferência de ícone), e nunca para informação necessária. Explicação vai em **helper text abaixo do campo**, sempre visível e ligada por `aria-describedby`. Conteúdo mais longo e opcional vai em popover acionado por clique/toque ou em link "Saiba mais".

### 4. Vazio que parece erro
**Sintoma:** "nenhum resultado encontrado", sem saída. É a primeira tela de todo usuário novo, escrita como má notícia, e nenhum botão leva a pessoa para fora do lugar onde ela acabou de chegar.
**Regra:** a tela de lista inteira tem quatro estados (cheia, vazia, carregando, erro; ver `ux-checklist.md`), e todo estado vazio responde três coisas e oferece uma ação:
- **O que apareceria aqui** (uma frase concreta).
- **Por que está vazio** (primeira vez, filtro sem resultado, ainda carregando).
- **Botão para sair dali** ("Criar primeiro projeto", "Limpar filtros").
Tom de convite, não de falha. Diferencie "vazio de primeiro uso", "vazio por filtro" e "erro de carregamento" (este tem tentar de novo).

### 5. A tela que só existe em 1440
**Sintoma:** quatro cards lado a lado que não cabem em nenhum celular. A pessoa rola para o lado sem querer e acha que o site está quebrado, porque está.
**Regra:** **mobile-first**: escreva o layout base para 360 px e vá ampliando com `sm:`/`md:`/`lg:`. Colunas empilham (`grid-cols-1 md:grid-cols-2 lg:grid-cols-4`), tabelas largas ganham scroll próprio ou viram lista de cartões. Teste em **360 px antes de dar por pronto**, e confirme que não há scroll horizontal na página.

### 6. Card que flutua sem motivo
**Sintoma:** canto de 22, sombra de 34 e um pulinho no hover. Nada ali flutua de verdade: é um bloco de texto parado numa página parada.
**Regra de partida (ajuste nos tokens do projeto se a direção de design pedir outra coisa; o tema escolhido em `themes.md` prevalece — ex.: neubrutalismo usa sombra dura):** **borda de 1 px em vez de sombra para separar e agrupar**, canto em torno de 10 px, e sombra só para o que realmente abre ou flutua** (dropdown, popover, dialog, sheet, toast). Card estático não tem sombra grande nem sobe no hover; se o card é clicável, o hover muda borda ou fundo, e o cursor e o foco deixam claro que é ação. Esses valores vivem em `--radius` e nos tokens de sombra, não espalhados em classes.

---

## Mais padrões a evitar

"Slop" é o visual e o texto médio, previsível, que aparece quando ninguém tomou decisões. O objetivo não é ser extravagante; é ser **intencional**. Para cada regra, a alternativa importa mais que a proibição.

## Visual
| Evite | Faça em vez disso |
|---|---|
| Gradiente roxo→azul/rosa como identidade | Cor de marca única e neutros calibrados; gradiente só com função (profundidade sutil, destaque pontual) |
| Blobs/orbes de blur e glow ao fundo | Textura sutil (grão, grid fino), formas geométricas com propósito ou fundo liso |
| Glassmorphism em tudo | Superfícies sólidas com borda fina; vidro só em um elemento sobreposto (nav, popover) |
| Texto com gradiente em todo título | Hierarquia por tamanho, peso e contraste; destaque em uma palavra por página, no máximo |
| `rounded-2xl shadow-xl` em tudo | Raio e sombra vindos do tema, com 2–3 níveis e uso coerente |
| Cards dentro de cards dentro de cards | Espaçamento, divisores e tipografia para agrupar; card só quando há ação ou item independente |
| Grid 3×1 de cards idênticos para tudo | Varie: lista editorial, bento com hierarquia real, tabela, alternância imagem/texto |
| Hero centralizado, badge + título + 2 botões + mockup | Composição assimétrica, texto alinhado à esquerda, visual real do produto, prova concreta |
| Dark mode neon por padrão | Escolha claro ou escuro pelo contexto do produto; contraste e hierarquia primeiro |
| Ícones em círculos coloridos pastel para cada feature | Poucos ícones, consistentes, ou nenhum; use número, imagem ou diagrama |
| Emoji como ícone | Lucide ou outro conjunto único, com traço e tamanho uniformes |
| Mockups/ilustrações genéricas 3D, fotos de banco óbvias | Capturas reais do produto, ilustração própria simples, ou tipografia como elemento visual |
| Fonte padrão sem decisão | Par tipográfico escolhido: display com personalidade + texto legível; escala tipográfica definida |

## Layout e ritmo
- Defina uma escala de espaçamento e use-a. Espaçamento arbitrário (`mt-[13px]`) denuncia falta de sistema.
- Alterne densidade: seção densa → respiro → seção densa. Todas as seções com o mesmo padding e a mesma estrutura cansam.
- Largura de leitura: 60–75 caracteres por linha em texto corrido.
- Alinhamento consistente: escolha uma grade e respeite-a. Centralizar tudo é a saída preguiçosa.
- Hierarquia clara: se tudo é destacado, nada é.

## Copy
Evite palavras e estruturas de piloto automático:
- "Revolucione", "Eleve", "Desbloqueie", "Potencialize", "Transforme", "Perfeitamente", "de ponta", "soluções inovadoras".
- "Não é apenas X, é Y." / "Mais do que um X, um Y."
- Três benefícios em tríade com adjetivos vazios.
- Títulos de seção do tipo "Por que escolher a gente?", "Tudo o que você precisa".

Prefira:
- Afirmações específicas e verificáveis ("Emite nota fiscal em 8 segundos"), no vocabulário do cliente.
- Verbos concretos nos botões ("Criar conta grátis", "Ver preços"), não "Saiba mais" em tudo.
- Tom consistente com a direção de design.

## Conteúdo falso
- Nada de depoimentos, nomes, logos de clientes, notas "4,9/5" ou números de usuários inventados apresentados como reais.
- Sem lorem ipsum. Se faltar conteúdo, **peça ao usuário** e marque como placeholder na entrega — nunca invente dados, pessoas ou avaliações (regra da skill `aida-high-converting-landing-page`).
- Imagens: sem URLs aleatórias do Unsplash que podem quebrar ou destoar. Use arquivos locais, SVGs próprios ou peça os assets.

## Movimento
- Sem tudo entrando de baixo com fade na mesma cadência.
- Sem parallax exagerado, bounce, spin ou pulse infinito.
- Um padrão de revelação consistente; um momento marcante de animação por página.

## Código (slop também mora aí)
- Cor, raio e espaçamento fora dos tokens (`bg-[#6d28d9]`, `rounded-[14px]`).
- Componentes de 400 linhas, `div` no lugar de `button`/`nav`/`section`/`ul`.
- Copiar bloco do shadcnblocks sem adaptar tema e copy.
- `any`, `// @ts-ignore`, `useEffect` para tudo.
- Estilos duplicados em vez de variantes (`cva`) do componente.

## Teste final (faça antes de entregar)
1. **Teste do desfoque**: borre os olhos; a hierarquia ainda aparece?
2. **Teste do logo trocado**: se trocar nome e logo por outro produto e a página continuar servindo, ela é genérica demais.
3. **Teste do print**: alguém reconheceria que é essa marca só pelo screenshot?
4. **Teste da remoção**: tire um efeito, um card ou um parágrafo. Piorou? Se não, deixe tirado.
