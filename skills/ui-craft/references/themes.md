# UI Themes — referência obrigatória de `ui-craft`

> Antes uma skill autônoma (`ui-themes`), esta é agora uma **referência** de `ui-craft`, lida obrigatoriamente antes de escrever qualquer interface e usada na auditoria final.

Você é um Arquiteto de Design Systems e Engenheiro de Interface. Sua missão é garantir que toda a interface construída nesta sessão obedeça rigorosamente a **um único tema visual escolhido pelo usuário**, coerente com o público-alvo, o nicho, o nível de seriedade/modernidade e o papel do movimento na interface.

## Hierarquia de decisões

| Skill / referência | Decide | Precedência |
| :--- | :--- | :--- |
| `aida-high-converting-landing-page` | Gate estratégico, copy, prova social, conversão e identidade/dados informados pelo usuário | Prevalece em dados, pessoas, avaliações, identidade e estrutura da landing page |
| Esta referência (`themes.md`) | Tema visual obrigatório e contrato de 10 parâmetros | Prevalece em aparência e movimento sobre os padrões genéricos de anti-slop |
| `ui-craft` | Stack, componentes, estados, acessibilidade, performance e revisão | Implementação |

## Regra de Ouro (Inviolável)
**NUNCA** comece a codificar páginas ou componentes sem antes ter:
1. A **Identidade Visual** informada pelo usuário (cores, tipografia, logo/referência e diretrizes) — ou autorização explícita dele para propor uma do zero. Se faltar, **solicite explicitamente**: não deduza, não suponha (regra da skill AIDA, §2).
2. O **Tema Visual** escolhido pelo usuário dentre as opções da Fase 1. Use o mapa e o atalho para **sugerir**, nunca para aplicar sem escolha/confirmação.
3. O **Contrato de Tokens (Os 10 Parâmetros)** materializado no projeto (via variáveis CSS, configuração Tailwind ou arquivo `THEME.md`), mapeando os papéis das cores para os tokens semânticos da `ui-craft`.

Se o usuário pedir uma tela ou componente sem especificar identidade ou tema, **apresente as opções disponíveis (Fase 1)**, recomende as mais indicadas ao contexto e **pergunte ao usuário** antes de gerar código.

---

## Fase 1: Seleção e Indicação do Tema Visual por Cenário e Movimento

**Regra obrigatória de geração automática (Vektor):** antes de gerar o HTML de um site/prévia, o sistema deve selecionar explicitamente **um tema** desta lista com base nos dados do lead (categoria/nicho, nome/posicionamento, nota e avaliações, público e mídia disponível) e registrar a escolha; nunca usar um tema fixo para todos os leads. A seleção deve vir antes da geração e o HTML deve declarar o tema escolhido (`data-theme="<tema>"`). `SITE_TEMA` no `.env` serve apenas como fallback quando não houver regra/categoria identificada.

Use o mapa abaixo para **sugerir** ao usuário o tema ideal de acordo com o contexto do projeto e explicar o papel das animações e transições. A escolha final é sempre do usuário — nunca aplique um tema apenas porque o contexto "combina".

### Grupo A — Clássicos & Sistemas de Produto
1. **Minimalista / Flat UI:**
   * **Mais indicado para:** produtos digitais focados em clareza, apps utilitários, SaaS de produtividade, portfólios profissionais e negócios que querem passar objetividade e modernidade limpa sem excessos.
   * **Animações & Transições:** *discretas e rápidas* (`120ms–180ms`, `ease-out`). Ajudam em microfeedbacks (hover, abertura de menus/modais) sem chamar atenção para si; evite animações longas ou exageradas.
   * **Assinatura:** superfícies planas, respiro generoso, bordas finas de baixo contraste, foco em legibilidade.
2. **Dark Mode / High-Contrast Tech:**
   * **Mais indicado para:** ferramentas para desenvolvedores, plataformas de IA/dados, painéis analíticos, produtos tech modernos e apps usados em ambientes com pouca luz ou longas sessões.
   * **Animações & Transições:** *precisas e técnicas* (`100ms–160ms`, curvas suaves ou lineares curtas). Úteis para indicadores de estado, atualizações de dados e transições de painel; evite efeitos pesados que sobrecarreguem em longas sessões.
   * **Assinatura:** fundos escuros em camadas (`#09090B` / `#18181B`), bordas sutis de `1px`, acentos elétricos e tipografia técnica + mono.
3. **Bento Grid:**
   * **Mais indicado para:** páginas de apresentação de produto/SaaS modernas, dashboards modulares, vitrines de funcionalidades e marcas tech/jovens que buscam escaneabilidade visual.
   * **Animações & Transições:** *moderadas e modulares* (`180ms–260ms`, `ease-out`). Funcionam bem em *hover* sutil nos blocos, revelação escalonada (*stagger*) leve ou expansão de cartão; mantenha os blocos estáveis para não prejudicar a leitura.
   * **Assinatura:** blocos modulares assimétricos em grade rigorosa, cantos médios/grandes uniformes, hierarquia por proporção.
4. **Corporate / Enterprise Clean:**
   * **Mais indicado para:** empresas mais sérias, corporações, setor financeiro, jurídico, saúde, logística, B2B tradicional e sistemas internos que exigem confiança, estabilidade e clareza operacional.
   * **Animações & Transições:** *mínimas e sóbrias* (`100ms–150ms`, apenas transições simples de cor/borda/opacidade). Em sistemas corporativos e de alta densidade, **menos movimento é melhor** para transmitir previsibilidade, seriedade e velocidade operacional.
   * **Assinatura:** sóbrio, confiável, alta densidade informacional clara, cores institucionais (azul/ardósia).
5. **Swiss / International Typographic Style:**
   * **Mais indicado para:** estúdios de design, arquitetura, cultura, publicações técnicas, agências e projetos que buscam sofisticação racional, precisão editorial e modernidade clássica.
   * **Animações & Transições:** *contidas e geométricas* (`120ms–180ms`, `cubic-bezier(0.2, 0, 0, 1)`). Devem parecer mecânicas e controladas, respeitando a grade; evite efeitos elásticos ou saltos decorativos que quebram o rigor suíço.
   * **Assinatura:** grade matemática visível (`1px`), alinhamento rigoroso à esquerda, escala tipográfica forte e acento pontual.

### Grupo B — Expressivos & Táteis
6. **Neubrutalism / Neo-Brutalism:**
   * **Mais indicado para:** público jovem, criadores independentes, startups ousadas, ferramentas criativas, comunidades e marcas que querem quebrar o padrão corporativo com atitude e alto contraste.
   * **Animações & Transições:** *secas, instantâneas ou em degrau* (`60ms–120ms` ou sem transição longa). O movimento característico aqui é o deslocamento direto no eixo X/Y (`translate`) e o colapso/troca da sombra dura sem desfoque — mais "mecânico/bruto" do que fluido.
   * **Assinatura:** bordas pretas espessas (`2px–4px`), sombras duras deslocadas sem blur (`4px 4px 0 #000`), cantos retos (`0px`), cores vibrantes.
7. **Glassmorphism:**
   * **Mais indicado para:** interfaces modernas de consumo, apps mobile/desktop contemporâneos, hubs de mídia, painéis flutuantes e experiências visuais leves sobre fundos ricos.
   * **Animações & Transições:** *fluidas e atmosféricas* (`200ms–350ms`, `ease-out`). Transições suaves de opacidade, `backdrop-filter` e leve flutuação combinam muito bem com o efeito de vidro — desde que não causem queda de FPS em GPUs fracas.
   * **Assinatura:** painéis translúcidos com `backdrop-blur`, bordas semitransparentes iluminadas e fundo vibrante/gradiente.
8. **Neumorphism (Soft UI):**
   * **Mais indicado para:** controles específicos de áudio, smart home, calculadoras, widgets táteis ou apps de bem-estar com poucos elementos na tela; **evitar** em telas com muita informação ou texto longo por conta do contraste.
   * **Animações & Transições:** *táteis e suaves* (`150ms–220ms`). A transição entre estado elevado (sombra externa dupla) e pressionado (`inset`) é central para o efeito, mas deve ser contida para não parecer lenta.
   * **Assinatura:** relevo tátil monocromático usando sombras duplas opostas (clara no topo/esquerda, escura na base/direita), zero bordas.
9. **Claymorphism:**
   * **Mais indicado para:** apps infantis ou lúdicos, educação divertida, jogos casuais, produtos amigáveis para família e marcas que querem parecer macias, acessíveis e acolhedoras.
   * **Animações & Transições:** *macias e elásticas* (`220ms–350ms`, curvas *spring* ou *ease-out* suave). Leve compressão ao clicar e retorno suave reforçam a sensação de massinha/argila, sem movimentos bruscos.
   * **Assinatura:** superfícies fofas 3D pastel com cantos muito arredondados e sombras internas + externas difusas.
10. **Playful / Rounded / Organic:**
    * **Mais indicado para:** crianças, educação básica, apps de hábitos/bem-estar descontraídos, pet shops, alimentação casual e públicos que respondem bem a simpatia, leveza e dinamismo.
    * **Animações & Transições:** *expressivas e vivas* (`180ms–320ms`, com *bounce* ou *spring* moderado). Botões que afundam (`translate-y`), ícones que reagem ao hover e microanimações divertidas são um ponto forte — mantendo controle para não cansar a vista.
    * **Assinatura:** cantos máximos (`rounded-3xl` / `rounded-full`), botões 3D apertáveis (`border-b-4`), sombras tingidas e tipografia arredondada.
11. **Skeuomorphic / Tactile:**
    * **Mais indicado para:** sintetizadores, instrumentos musicais, equipamentos de áudio/vídeo, simuladores, painéis de controle físico ou produtos nostálgicos que ganham com sensação mecânica real.
    * **Animações & Transições:** *físicas e mecânicas* (`100ms–200ms`). Chaveamentos, giro de controles e pressões de botão devem simular peso e travamento físico real, evitando animações flutuantes irreais.
    * **Assinatura:** simulação de materiais físicos reais, gradientes de iluminação, chanfros e relevo `inset`.

### Grupo C — Editoriais & Conceituais
12. **Editorial / Luxury Serif:**
    * **Mais indicado para:** marcas de luxo, moda sofisticada, gastronomia autoral, imóveis de alto padrão, revistas digitais e negócios sérios que buscam elegância, autoridade e refinamento.
    * **Animações & Transições:** *lentas, suaves e discretas* (`300ms–600ms`, `ease-out` elegante). *Fades* graduais e deslocamentos mínimos passam calma e sofisticação; **evite** *bounces*, *shakes* ou animações rápidas e agitadas que comprometem o ar de luxo.
    * **Assinatura:** fontes serifadas de alto contraste, paletas orgânicas (creme, carvão, terrosos), linhas *hairline* (`0.5px–1px`) e cantos retos.
13. **Monochrome / High-Contrast Editorial:**
    * **Mais indicado para:** portfólios de fotografia, arte, moda conceitual, publicações de opinião e marcas minimalistas sofisticadas que priorizam tipografia e imagem sem distração de cor.
    * **Animações & Transições:** *contidas e sóbrias* (`150ms–300ms`). Inversões de contraste ou *fades* limpos funcionam bem; excesso de movimento distrai da fotografia e do texto.
    * **Assinatura:** escala rigorosa de preto, branco e cinzas, fotografia P&B e impacto tipográfico.
14. **Aurora / Mesh Gradient:**
    * **Mais indicado para:** landing pages de lançamentos modernos, produtos de IA, fintechs jovens, plataformas criativas e marcas que querem transmitir inovação, fluidez e energia contemporânea.
    * **Animações & Transições:** *orgânicas e contínuas* (ex.: deriva lenta de gradientes de fundo em `8s–20s` e transições de UI em `200ms–300ms`). **Atenção:** mantenha o movimento de fundo bem sutil para não atrapalhar a leitura nem gerar custo excessivo de CPU/GPU.
    * **Assinatura:** manchas de gradiente orgânicas desfocadas sobre fundo limpo ou translúcido.
15. **Paper / Scrapbook / Collage:**
    * **Mais indicado para:** projetos artesanais, papelaria, diários, zines, eventos culturais, comunidades criativas e marcas com pegada humana, afetiva e feita à mão.
    * **Animações & Transições:** *leves e pontuais* (`140ms–240ms`). Pequenas inclinações (*tilt*) ou elevação sutil de "recorte" ao passar o mouse combinam com o tema, mas devem ser moderadas para o layout não parecer bagunçado ou instável.
    * **Assinatura:** textura de papel, bordas tracejadas, sobreposições estilo Polaroid e fita adesiva.
16. **Bauhaus / Geometric Modernism:**
    * **Mais indicado para:** projetos culturais, design de produto, educação visual, plataformas criativas e marcas que querem uma identidade artística, estruturada e moderna com forte geometria.
    * **Animações & Transições:** *geométricas e diretas* (`150ms–240ms`, eixos cartesianos claros). Movimentos horizontais/verticais limpos ou rotações/escalas precisas combinam com a linguagem geométrica.
    * **Assinatura:** blocos em cores primárias (vermelho, azul, amarelo), formas geométricas puras e equilíbrio assimétrico.
17. **Cyberpunk / Neon Futurism:**
    * **Mais indicado para:** games, e-sports, entretenimento geek/sci-fi, eventos tech noturnos e produtos voltados a nichos gamers/jovens que buscam impacto visual agressivo; **evitar** em negócios tradicionais ou leitura longa.
    * **Animações & Transições:** *rápidas, nítidas ou com pulso/scan sutil* (`80ms–180ms`). Acendimento de bordas neon e transições ágeis combinam com o tema, mas **evite** *glitch* contínuo ou piscadas agressivas em textos, botões ou áreas de leitura.
    * **Assinatura:** fundo escuro, cantos chanfrados (`clip-path`), bordas neon ciano/magenta e tipografia sci-fi.
18. **Retro / Y2K / Pixel UI:**
    * **Mais indicado para:** jogos retrô, cultura pop dos anos 90/2000, projetos indie, música eletrônica/alternativa e públicos jovens/nostálgicos que buscam identidade marcante e fora do óbvio.
    * **Animações & Transições:** *em passos/frames ou instantâneas* (`0ms` ou `steps()`). Em interfaces retrô/pixel, transições sem interpolação suave (ou com poucos passos) costumam soar mais autênticas que *easings* modernos.
    * **Assinatura:** bordas chanfradas estilo OS clássico (Win95/Mac), cantos `0px`, fontes pixeladas ou de sistema.
19. **Vaporwave / Synthwave 80s:**
    * **Mais indicado para:** playlists, entretenimento retrô-futurista, estética anos 80, arte digital e experiências temáticas voltadas a nichos criativos ou nostálgicos.
    * **Animações & Transições:** *retrô-futuristas e ambientes* (ex.: rolagem contínua suave de grade/horizonte ou *glow* sutil, com transições de UI de `180ms–300ms`). Mantenha o movimento controlado para não gerar cansaço visual.
    * **Assinatura:** gradientes pôr do sol, grade perspectiva retrô, brilho neon rosa/ciano e títulos itálicos.
20. **Terminal / CLI / Hacker UI:**
    * **Mais indicado para:** ferramentas de linha de comando, automação, segurança, infraestrutura, documentação técnica avançada e públicos estritamente técnicos/desenvolvedores.
    * **Animações & Transições:** *praticamente nulas ou instantâneas* (`0ms–80ms`, com cursor piscante opcional). Terminais valorizam resposta imediata; animações longas ou decorativas vão contra a estética e a produtividade do estilo.
    * **Assinatura:** fundo `#000000`, texto monoespaçado verde/âmbar fósforo, bordas ASCII ou `1px` sólidas e ações entre colchetes `[ AÇÃO ]`.

### Atalho Rápido de Recomendação por Perfil e Ritmo de Movimento
*Use este atalho **apenas para sugerir** ao usuário; nunca para aplicar um tema automaticamente.*
* **Crianças / Público infantil / Lúdico:** `Playful / Rounded / Organic` ou `Claymorphism` *(animações expressivas/elásticas moderadas)*.
* **Empresas sérias / B2B tradicional / Confiança:** `Corporate / Enterprise Clean` ou `Minimalista / Flat UI` *(transições discretas ou mínimas, foco em estabilidade)*.
* **Sofisticação / Luxo / Elegância:** `Editorial / Luxury Serif` ou `Monochrome / High-Contrast Editorial` *(transições suaves e contidas, sem saltos)*.
* **Público jovem / Moderno / Inovação:** `Bento Grid`, `Aurora / Mesh Gradient`, `Glassmorphism` ou `Neubrutalism` *(movimento conforme a energia do tema: fluido ou seco/bruto)*.
* **Sistemas técnicos / Dev / Dados:** `Dark Mode / High-Contrast Tech` ou `Terminal / CLI / Hacker UI` *(respostas rápidas ou instantâneas, zero floreio)*.

---

## Fase 2: Materialização do Contrato de Tokens (Os 10 Parâmetros)

Assim que o tema for escolhido, **defina e aplique explicitamente** os 10 parâmetros abaixo antes de criar qualquer tela. **As cores vêm do usuário; as skills definem onde cada cor é usada.** Todos os componentes do projeto devem consumir esses tokens:

| Parâmetro | O que deve ser travado | Exemplo de Token / Regra |
| :--- | :--- | :--- |
| **1. Características Marcantes** | A assinatura visual que não pode faltar em nenhuma tela | Ex: *Sombras sólidas deslocadas + badges em caixa alta* |
| **2. Sombras (`--shadow-*`)** | Tipo exato de elevação (nula, difusa, dura, dupla, `inset` ou tingida) | Ex: `4px 4px 0px 0px #000000` ou `shadow-none` |
| **3. Bordas (`--border-*`)** | Espessura, estilo (`solid`, `dashed`, `none`) e contraste | Ex: `2px solid #000000` ou `1px solid rgba(255,255,255,0.1)` |
| **4. Cantos Arredondados (`--radius-*`)** | Raio padrão para cards, botões, inputs e badges | Ex: `0px` (rígido), `8px` (moderado) ou `9999px` (pílula) |
| **5. Espaçamentos (`--space-*`)** | Densidade de respiro interno (`padding`) e entre blocos (`gap`) | Ex: `p-6 gap-6` (arejado) ou `p-3 gap-2` (denso/utilitário) |
| **6. Cores (`--color-*`)** | **Valores definidos pelo usuário** (HEX/nomes/referência da marca). A skill define **os papéis**: fundo base, superfície de card, texto primário, texto secundário e cor de destaque (accent) | Ex: Fundo `#F4F4F0`, Card `#FFFFFF`, Accent `#FFDE00` — ilustram papéis, não valores a copiar |
| **7. Tipografia (`--font-*`)** | Família de títulos, família de corpo/UI, peso, tracking e uso de caixa alta | Ex: `Space Grotesk` (Bold, uppercase) + `JetBrains Mono` |
| **8. Formas** | Geometria predominante dos elementos auxiliares, ícones e divisores | Ex: *Ícones outline 1.5px, divisores retos de ponta a ponta* |
| **9. Alinhamentos** | Regra de eixo do layout (esquerda rigorosa, centralizado, assimétrico ou tabular) | Ex: *Textos à esquerda, números em `tabular-nums` à direita* |
| **10. Animações & Transições (`--motion-*`)** | Duração, curva de easing, nível de expressividade e o que **não** animar | Ex: `120ms ease-out` apenas em cor/borda; sem bounce ou parallax |

### Mapeamento dos papéis de cor para os tokens da `ui-craft`

| Papel guiado pela skill | Token de destino |
| :--- | :--- |
| Fundo base | `--background` |
| Superfície de card | `--card` |
| Texto primário | `--foreground` |
| Texto secundário | `--muted-foreground` |
| Cor de destaque (accent) | `--primary` / `--accent` |
| Bordas | `--border` |
| Anel de foco | `--ring` |

Nunca invente os valores: converta os valores informados pelo usuário para os tokens semânticos (OKLCH, conforme `ui-craft/references/setup.md`) e mantenha os papéis coerentes com o tema escolhido.

---

## Fase 3: Regras de Execução Durante o Desenvolvimento

Estas regras **prevalecem sobre os padrões genéricos de anti-slop da `ui-craft`** (ex.: "borda de 1px em vez de sombra"): quando o tema escolhido pedir outra coisa, o tema vence — desde que contraste, foco visível e `prefers-reduced-motion` sejam respeitados. Em caso de conflito com dados, pessoas, avaliações ou identidade, prevalece a skill `aida-high-converting-landing-page`, e o campo é solicitado ao usuário.

Ao construir **qualquer** seção (Navbar, Hero, Cards, Formulários, Tabelas, Modais, Footers):

1. **Adequação ao Contexto + Consistência Transversal:** Todo componente deve respeitar a intenção do tema escolhido (ex.: se for para empresa séria, manter clareza e sobriedade; se for infantil/jovem, manter leveza ou energia) e usar exatamente os mesmos tokens de aparência e movimento definidos no contrato do tema.
2. **Proibição de Deriva Estética e de Movimento (Anti-Drift):**
   - Se o tema for **Neubrutalism** ou **Swiss**, **nunca** adicione `shadow-lg` difuso, `rounded-xl` "só para suavizar um modal" ou transições elásticas/lentas fora do tom.
   - Se o tema for **Minimalista**, **Corporate** ou **Editorial**, **nunca** adicione gradientes neon, bordas grossas ou animações saltitantes/agressivas.
   - Se o tema for **Terminal / CLI** ou **Corporate**, **nunca** encha a interface de transições demoradas ou efeitos decorativos que atrasem a interação.
   - Se o tema for **Neumorphism**, **nunca** use bordas sólidas escuras ao redor dos inputs.
3. **Estados Interativos Coerentes:** Defina explicitamente `hover`, `active` e `focus-visible` usando a física e o ritmo do tema:
   - *Neubrutalism:* no `hover` ou `active`, desloca o elemento (`translate-x-[2px] translate-y-[2px]`) e ajusta a sombra dura de forma seca/rápida.
   - *Glassmorphism:* no `hover`, aumenta suavemente a opacidade do fundo e o brilho da borda.
   - *Playful / Clay:* no `active`, reduz a elevação/borda inferior (`border-b-0` / `translate-y-1`) com resposta elástica controlada.
   - *Corporate / Minimalista / Tech / Terminal:* altera sutilmente superfície, borda ou foco com velocidade adequada ao perfil.
4. **Acessibilidade, Legibilidade e `prefers-reduced-motion`:** Garanta contraste legível para textos, estados de foco visíveis no teclado e suporte a `prefers-reduced-motion: reduce` (desativando ou reduzindo drasticamente animações de movimento/deslocamento para usuários sensíveis a movimento).
5. **Movimento coerente com a `ui-craft`:** Use `transform` e `opacity` como base. `backdrop-filter` e deriva lenta de gradiente só quando fizerem parte da assinatura do tema (ex.: Glassmorphism, Aurora), de forma sutil, sem animar layout e sempre com `prefers-reduced-motion`.

---

## Fase 4: Checklist de Auditoria Antes de Entregar Código

Antes de finalizar cada resposta com código de interface, valide mentalmente:
- [ ] A identidade visual (incluindo as cores) veio do usuário, ou ele autorizou explicitamente uma proposta do zero?
- [ ] O tema foi escolhido pelo usuário dentre as opções disponíveis?
- [ ] As cores informadas foram aplicadas exatamente nos papéis guiados pela skill (fundo, superfície, texto primário/secundário, acento)?
- [ ] O tema escolhido faz sentido para o público-alvo, o tom do projeto e o papel das animações?
- [ ] Todos os 10 parâmetros do tema escolhido foram aplicados de forma uniforme?
- [ ] Algum componente introduziu sombras, cantos, fontes ou animações de outro tema?
- [ ] As animações e transições têm duração e curva adequadas ao tema (sem exagero em temas sérios/editoriais/técnicos nem rigidez excessiva em temas lúdicos/fluidos), respeitando `prefers-reduced-motion`?
- [ ] As variáveis CSS / classes Tailwind estão reutilizáveis e limpas (sem estilos inline arbitrários contraditórios)?
- [ ] Os estados `hover`, `active` e `disabled` seguem a física visual do tema?
